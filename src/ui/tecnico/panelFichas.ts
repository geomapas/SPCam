import L from 'leaflet';
import { FORMULARIOS } from '@/config';
import { archivoFoto, borrarRegistroNube, detalleRegistro, listarRegistros, type ResumenRegistro } from '@/data/api/lecturaApi';
import { crearFichaDetalle, type VistaDetalle } from '@/ui/gestor/fichaDetalle';
import { alertasPendientes, descartarAlerta, suscribirAlertas } from '@/data/api/alertasApi';
import { crearGestorFormularios, idControl, type FormularioLocal, type GestorFormularios, type RegistroLocal } from '@/domain/formularios';
import { registroDesdeNube } from '@/domain/formularios/desdeNube';
import { indexar } from '@/domain/formularios/motor';
import type { FotoLocal } from '@/domain/formularios/tipos';
import { puede, puedeAlguno } from '@/domain/permisos';
import { usuarioActual } from '@/domain/sesion';
import { EVENTO_VENTANA, fichaVisibleEnMapa, fijarControlesVisibles } from '@/domain/ventanaControles';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoCerrar, iconoFicha, iconoFiltros, iconoMas, iconoNube, iconoNubeOff, iconoPapelera, iconoSync } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';
import { COLOR_ESTADO_FICHA, iconoPin } from '@/ui/shared/mapa';
import { crearHoja, crearPanelDeslizable, crearPopover } from '@/ui/shared/superficies';
import { detalleAlerta, resumenAlerta } from '@/ui/gestor/campanaAlertas';
import { defFecha } from '@/ui/gestor/filtrosRegistros';
import { montarDibujoArea } from './dibujarArea';
import { montarEditorFicha } from './editorFicha';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const fechaCorta = (t: number) =>
  new Date(t).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Cuántas filas se pintan como máximo en la lista (el filtro por fechas sirve para afinar). */
const MAX_FILAS = 200;

/**
 * Fichas de muestreo del dispositivo.
 *  · «+ Control» (`boton`): despliega la opción de crear una ficha nueva (de los formularios asignados, ya descargados) y
 *    la de actualizar los formularios desde la nube.
 *  · «Fichas» (`botonFichas`): hoja deslizable (media pantalla, ampliable arrastrando) con las fichas guardadas, borradores y
 *    completas, y un filtro por fechas. Tocar una ficha lleva el mapa a su punto SIN abrirla; la ficha se abre tocando su chincheta.
 */
export function montarPanelFichas(opts: {
  boton: HTMLElement;
  botonFichas: HTMLElement;
  mapa: L.Map;
  gestor?: GestorFormularios;
  /** Mientras se dibuja un área, tocar una geometría del mapa no debe abrir su ventana de atributos. */
  suspenderConsulta?: (suspendida: boolean) => void;
}): void {
  const { boton, mapa } = opts;
  const gestor = opts.gestor ?? crearGestorFormularios();
  const dibujo = montarDibujoArea({ mapa, suspenderConsulta: opts.suspenderConsulta });
  const editor = montarEditorFicha({ gestor, dibujo });
  let descargando = false;
  let enviando = false;
  let ultimoEnvio = 0;
  let ultimaDescarga = 0;
  let estadoDescarga = '';
  let formularios: FormularioLocal[] = [];
  let registros: RegistroLocal[] = [];
  /**
   * Lista única para el técnico: las fichas del dispositivo y, mezcladas sin distinción, las suyas que solo están en la nube
   * (hechas con otro móvil o antes de reinstalar). Estas últimas se abren como cualquier otra: al tocarlas se traen sus datos y fotos.
   */
  type FichaVista = RegistroLocal & { soloNube?: true };
  let fichas: FichaVista[] = [];
  let enNube: ResumenRegistro[] = [];
  let ultimaNube = 0;
  let consultandoNube = false;
  let abriendoNube = false;

  const panel = crearPanelDeslizable({ boton: opts.botonFichas, titulo: 'Fichas', alAbrir: () => {
      void refrescar();
      void traerNube();
    } });
  const raiz = el('div', 'fichas-lista');
  const filtro = { desde: '', hasta: '' };
  const cajaFiltro = el('div', 'desliz-filtro');
  cajaFiltro.hidden = true;
  const btnFiltro = el('button', 'btn-icono');
  btnFiltro.type = 'button';
  btnFiltro.title = 'Filtrar por fechas';
  btnFiltro.setAttribute('aria-label', 'Filtrar por fechas');
  btnFiltro.innerHTML = iconoFiltros(18);
  panel.acciones.prepend(btnFiltro);
  // Aviso de fichas sin enviar: a la izquierda del filtro, en la propia cabecera (sin líneas extra). Solo se ve con cobertura.
  const btnPend = el('button', 'btn-pendientes');
  btnPend.type = 'button';
  btnPend.hidden = true;
  btnPend.addEventListener('click', () => void enviar('manual'));
  panel.acciones.prepend(btnPend);
  const filtroActivo = (): boolean => filtro.desde !== '' || filtro.hasta !== '';
  const marcarFiltro = (): void => void btnFiltro.classList.toggle('activo', !cajaFiltro.hidden || filtroActivo());
  const defF = defFecha(filtro);
  const montarFiltro = (): void => {
    cajaFiltro.replaceChildren();
    defF.construir(cajaFiltro, () => {
      marcarFiltro();
      pintar();
    });
    const quitar = el('button', 'btn btn-suave btn-mini', 'Quitar filtro');
    quitar.type = 'button';
    quitar.addEventListener('click', () => {
      defF.quitar();
      montarFiltro();
      marcarFiltro();
      pintar();
    });
    cajaFiltro.append(quitar);
  };
  montarFiltro();
  btnFiltro.addEventListener('click', () => {
    cajaFiltro.hidden = !cajaFiltro.hidden;
    marcarFiltro();
  });
  panel.cuerpo.append(cajaFiltro, raiz);
  const cumpleFecha = (r: RegistroLocal): boolean => {
    if (filtro.desde && r.fecha_hora < new Date(`${filtro.desde}T00:00:00`).getTime()) return false;
    if (filtro.hasta && r.fecha_hora > new Date(`${filtro.hasta}T23:59:59.999`).getTime()) return false;
    return true;
  };

  // «+ Control»: solo despliega crear un control nuevo (uno por formulario asignado) y actualizar los formularios
  const nueva = el('div', 'fichas-nueva');
  const menuNuevo = crearPopover({ boton, zona: 'dock', alinear: 'centro', etiqueta: 'Nuevo control', contenido: nueva });
  /** La hoja de fichas estaba abierta al abrir una ficha: se vuelve a abrir al cerrarla. */
  let reabrir = false;

  // Pinpoints: una chincheta por cada ficha con posición (ámbar = borrador, verde claro = completa, verde oscuro = validada). Al pulsarla se abre la ficha.
  const pines = L.layerGroup().addTo(mapa);
  function pintarPines(): void {
    pines.clearLayers();
    for (const r of fichas) {
      if (r.lat === null || r.lon === null || !fichaVisibleEnMapa(r)) continue; // capa apagada o fuera de la ventana de fechas
      // ámbar = borrador, verde claro = completa, verde oscuro = validada
      const color = COLOR_ESTADO_FICHA[r.estado === 'BORRADOR' ? 'BORRADOR' : r.estado === 'VALIDADO' ? 'VALIDADO' : 'COMPLETO'];
      L.marker([r.lat, r.lon], { icon: iconoPin(color), title: idControl(r), keyboard: false })
        .on('click', () => void abrirFicha(r))
        .addTo(pines);
    }
  }
  /**
   * Acerca el mapa al punto de la ficha (sin alejarlo si ya está más cerca). Con la hoja de fichas abierta, el punto
   * queda centrado en la parte del mapa que se ve por encima de ella.
   */
  function irA(r: { lat: number | null; lon: number | null }): void {
    if (r.lat === null || r.lon === null) return;
    const zoom = Math.max(mapa.getZoom(), FORMULARIOS.zoomAlAbrir);
    const tapado = Math.max(panel.alturaOcupada(), editor.alturaOcupada());
    const punto = L.latLng(r.lat, r.lon);
    const centro = tapado > 0 ? mapa.unproject(mapa.project(punto, zoom).add([0, tapado / 2]), zoom) : punto;
    mapa.setView(centro, zoom);
  }
  /** Un aro que late un instante alrededor del punto, para verlo enseguida entre el resto de chinchetas. */
  let aro: L.CircleMarker | null = null;
  function resaltar(r: { lat: number | null; lon: number | null }): void {
    if (r.lat === null || r.lon === null) return;
    aro?.remove();
    const a = L.circleMarker([r.lat, r.lon], { radius: 26, color: 'var(--acento)', weight: 3, fillOpacity: 0.12, interactive: false }).addTo(mapa);
    aro = a;
    window.setTimeout(() => {
      a.remove();
      if (aro === a) aro = null;
    }, 3000);
  }
  /** Tocar una ficha de la lista: lleva al punto (no la abre). Sin posición GPS no hay chincheta, así que esa sí se abre. */
  function llevarA(r: FichaVista): void {
    if (r.lat === null || r.lon === null) return void abrirFicha(r);
    panel.plegar(); // si estaba ampliada, vuelve a media pantalla para que el punto se vea
    irA(r);
    resaltar(r);
  }

  // Al cerrar la ficha sin completarla se vuelve a la hoja de fichas (si estaba abierta); al completarla se ve la chincheta en el mapa.
  editor.alCerrar((r) => {
    if (r) irA(r);
    if (reabrir) panel.abrir();
    reabrir = false;
    void refrescar();
  });
  editor.alCompletar((r) => {
    fijarControlesVisibles(true); // la ficha recién completada debe verse en el mapa aunque la capa estuviera apagada
    reabrir = false;
    panel.cerrar();
    irA(r);
    void enviar('tras-completar');
  });
  gestor.suscribir(() => void refrescar());
  window.addEventListener(EVENTO_VENTANA, pintarPines); // ajuste «Controles al abrir» o interruptor de la capa
  void refrescar();

  async function refrescar(): Promise<void> {
    const [f, r, borrando] = await Promise.all([gestor.formulariosDisponibles(), gestor.listarRegistros(), gestor.pendientesDeBorrado()]);
    formularios = f;
    registros = r;
    const locales = new Set(r.map((x) => x.id));
    const yo = usuarioActual().email.toLowerCase();
    const soloNube = enNube
      .filter((x) => !locales.has(x.id) && !borrando.includes(x.id) && x.tecnico_email.toLowerCase() === yo)
      .map((x): FichaVista => {
        const fecha = Date.parse(x.fecha_hora);
        return {
          id: x.id, id_formulario: x.id_formulario, version: x.version, nombre_punto: x.nombre_punto, fecha_hora: fecha, lat: x.lat, lon: x.lon,
          altitud_m: null, precision_m: null, estado: x.estado, valores: {}, filas: {}, creado: fecha, modificado: x.enviado_en ? Date.parse(x.enviado_en) : fecha,
          pendienteNube: false, enviado_en: x.enviado_en ? Date.parse(x.enviado_en) : fecha, soloNube: true,
        } as FichaVista;
      });
    fichas = [...r, ...soloNube].sort((a, b) => b.modificado - a.modificado);
    pintarPines();
    pintar();
  }

  /** Pone al día la lista de fichas propias recientes de la nube (sin avisos: sin conexión se usa lo último que se supo). */
  async function traerNube(): Promise<void> {
    if (consultandoNube || !gestor.nubeDisponible || !puedeAlguno('ver_fichas_propias', 'ver_fichas_de_todos')) return;
    if (Date.now() - ultimaNube < 20_000) return;
    consultandoNube = true;
    try {
      enNube = (await listarRegistros()).registros;
      ultimaNube = Date.now();
      await refrescar();
    } catch {
      /* sin conexión o sin permiso: se sigue con lo que hay */
    } finally {
      consultandoNube = false;
    }
  }

  /** Abre una ficha que solo está en la nube: trae sus datos y fotos, la guarda en el dispositivo y la abre como cualquier otra. */
  async function abrirFichaNube(v: FichaVista): Promise<void> {
    if (abriendoNube) return;
    abriendoNube = true;
    try {
      const ya = await gestor.leerRegistro(v.id);
      if (ya) return void (await abrirFicha(ya));
      mostrarAviso('Abriendo la ficha…');
      const d = await detalleRegistro(v.id);
      if (!d.definicion) throw new Error('La versión del formulario de esta ficha ya no está disponible.');
      const registro = registroDesdeNube({ ...d.registro, id: v.id }, d.respuestas, d.definicion);
      const ind = indexar(d.definicion);
      const fotos: FotoLocal[] = [];
      const lista = d.fotos.filter((f) => f.pregunta);
      for (let i = 0; i < lista.length; i += 3) {
        await Promise.all(
          lista.slice(i, i + 3).map(async (f) => {
            const blob = await archivoFoto(v.id, f.id);
            const bloque = ind.preguntas.get(f.pregunta as string)?.bloque;
            const filaUid = f.fila !== null && bloque ? (registro.filas[bloque.codigo]?.[f.fila - 1]?.uid ?? null) : null;
            fotos.push({ id: f.id, registro: v.id, pregunta: f.pregunta as string, filaUid, fecha_hora: f.fecha_hora ? Date.parse(f.fecha_hora) : Date.now(), lat: f.lat, lon: f.lon, azimut: f.orientacion_grados, numero: f.numero, blob });
          }),
        );
      }
      fotos.sort((a, b) => a.fecha_hora - b.fecha_hora);
      const formulario: FormularioLocal = {
        clave: `${d.definicion.id_formulario}@${d.definicion.version}`,
        id_formulario: d.definicion.id_formulario,
        version: d.definicion.version,
        nombre: d.definicion.nombre,
        descripcion: null,
        publicada_en: null,
        definicion: d.definicion,
        descargado_en: Date.now(),
        asignado: false,
      };
      await gestor.importarDeNube(formulario, registro, fotos);
      const local = await gestor.leerRegistro(v.id);
      if (local) await abrirFicha(local);
    } catch (e) {
      mostrarAviso(e instanceof Error ? e.message : 'No se pudo abrir la ficha. Revisa la conexión.', 'error');
    } finally {
      abriendoNube = false;
    }
  }

  async function descargar(manual: boolean): Promise<void> {
    if (descargando || !puede('rellenar_formularios')) return;
    if (!gestor.nubeDisponible) {
      if (manual) mostrarAviso('Sin conexión con la nube: se usan los formularios ya descargados.', 'error');
      return;
    }
    if (!manual && Date.now() - ultimaDescarga < FORMULARIOS.descargaMinEntreVueltasMs) return;
    descargando = true;
    estadoDescarga = 'Actualizando formularios…';
    pintar();
    try {
      const r = await gestor.descargar();
      ultimaDescarga = Date.now();
      estadoDescarga = `Formularios actualizados · ${r.total} asignado${r.total === 1 ? '' : 's'}`;
      if (r.nuevas > 0) mostrarAviso(r.nuevas === 1 ? 'Formulario nuevo descargado.' : `${r.nuevas} formularios nuevos descargados.`);
      else if (manual) mostrarAviso('Los formularios ya están al día.');
    } catch (e) {
      estadoDescarga = 'No se pudieron actualizar los formularios';
      if (manual) mostrarAviso(e instanceof Error ? e.message : 'No se pudieron actualizar los formularios.', 'error');
    } finally {
      descargando = false;
      await refrescar();
    }
  }

  /**
   * Envía a la nube las fichas completas pendientes. `manual` y «tras completar» no esperan al mínimo entre vueltas.
   * Los avisos son breves y genéricos; el detalle no sale de la app.
   */
  async function enviar(modo: 'auto' | 'tras-completar' | 'manual'): Promise<void> {
    if (enviando || !puede('rellenar_formularios') || !gestor.nubeDisponible) return;
    if (modo === 'auto' && Date.now() - ultimoEnvio < FORMULARIOS.envioMinEntreVueltasMs) return;
    // Primero, lo que haya hecho un gestor (validar o reabrir fichas): una ficha validada ya no se puede modificar desde aquí
    try {
      const validadas = await gestor.sincronizarEstados();
      if (validadas > 0) {
        mostrarAviso(validadas === 1 ? 'Un gestor ha validado una de tus fichas: ya no se puede modificar.' : `Un gestor ha validado ${validadas} de tus fichas: ya no se pueden modificar.`);
        await refrescar();
      }
    } catch {
      /* sin conexión o sin permiso para consultar: se vuelve a intentar en la próxima vuelta */
    }
    try {
      if ((await gestor.pendientesDeEnvio()).length === 0 && (await gestor.pendientesDeBorrado()).length === 0) {
        if (modo === 'manual') mostrarAviso('No hay fichas pendientes de enviar.');
        return;
      }
    } catch {
      mostrarAviso('No se pudieron enviar las fichas.', 'error');
      return;
    }
    enviando = true;
    pintar();
    try {
      const r = await gestor.enviarPendientes({ forzar: modo === 'manual' });
      ultimoEnvio = Date.now();
      if (r.enviadas > 0) mostrarAviso(r.enviadas === 1 ? 'Ficha enviada a la nube.' : `${r.enviadas} fichas enviadas a la nube.`);
      if (r.rechazadas > 0) mostrarAviso('El servidor no aceptó alguna ficha. Revísala y vuelve a completarla.', 'error');
      else if (r.sinConexion && modo !== 'auto') mostrarAviso(r.mensaje ?? 'Sin conexión: se enviará cuando haya cobertura.', 'error');
    } catch {
      mostrarAviso('No se pudieron enviar las fichas.', 'error');
    } finally {
      enviando = false;
      await refrescar();
    }
  }

  async function abrirFicha(r: FichaVista): Promise<void> {
    if (r.soloNube) return abrirFichaNube(r);
    if (r.estado === 'VALIDADO' && !puede('editar_fichas_ajenas')) {
      mostrarAviso('Esta ficha ya está validada y no se puede modificar.');
      return;
    }
    const todos = await gestor.listarFormularios();
    const f = todos.find((x) => x.id_formulario === r.id_formulario && x.version === r.version);
    if (!f) {
      mostrarAviso('Falta la versión del formulario con la que se hizo esta ficha. Actualiza los formularios con conexión.', 'error');
      return;
    }
    reabrir = panel.abierta;
    editor.abrir(r, f);
    irA(r); // con la ficha a media altura, el punto queda centrado en la parte del mapa que se ve
  }

  async function nuevaFicha(f: FormularioLocal): Promise<void> {
    menuNuevo.cerrar();
    const r = await gestor.nuevoRegistro(f);
    reabrir = false;
    editor.abrir(r, f, { desplegada: true }); // una ficha nueva se abre desplegada del todo
  }

  function confirmarBorrar(r: FichaVista): void {
    const v = abrirModal({
      etiqueta: 'Ficha de muestreo',
      titulo: '¿Borrar esta ficha?',
      contenido: el('p', 'nota', r.estado !== 'BORRADOR' || r.enviado_en
          ? r.soloNube
            ? 'Se borrará de la nube (dejará de verse en la web). No se puede deshacer.'
            : 'Se borrará del dispositivo y de la nube (dejará de verse en la web). No se puede deshacer.'
          : 'Se borrará del dispositivo. No se puede deshacer.'),
      botones: [
        { texto: 'Cancelar' },
        {
          texto: 'Borrar',
          clase: 'coral',
          alPulsar: async () => {
            if (r.soloNube) await borrarRegistroNube(r.id);
            else await gestor.borrarRegistro(r.id);
            enNube = enNube.filter((x) => x.id !== r.id); // que no reaparezca hasta la próxima consulta
            v.cerrar();
            await refrescar();
          },
        },
      ],
    });
  }

  /** Chip de estado de una ficha: mismos nombres y estilos que en la web (Borrador · Completa · Validada). */
  function chipDe(r: RegistroLocal): [string, string] {
    if (r.estado === 'VALIDADO') return ['enviada', 'Validada']; // en la web «Validada» usa el estilo lleno
    if (r.estado !== 'COMPLETO') return ['borrador', 'Borrador'];
    return ['completo', 'Completa'];
  }

  /** Aviso de envío (solo cuando hay algo que contar): una ficha Completa que aún no está en la nube o que el servidor rechazó. */
  function chipEnvioDe(r: RegistroLocal): [string, string] | null {
    if (r.estado !== 'COMPLETO' || !r.pendienteNube || !r.error_envio) return null;
    return ['rechazada', 'No aceptada'];
  }

  /** Nube junto al nombre: verde = ya está en la nube; roja tachada = aún no se ha subido. Los borradores no llevan (aún no se envían). */
  function iconoNubeDe(r: RegistroLocal): HTMLElement | null {
    if (r.estado === 'BORRADOR') return null;
    const subida = !r.pendienteNube;
    const i = el('span', `nube-ficha ${subida ? 'subida' : 'sin-subir'}`);
    i.innerHTML = subida ? iconoNube(16) : iconoNubeOff(16);
    i.title = subida ? 'Subida a la nube' : 'Aún no subida a la nube';
    i.setAttribute('role', 'img');
    i.setAttribute('aria-label', i.title);
    return i;
  }

  /** Contenido del desplegable de «+ Control». */
  function pintarNueva(): void {
    nueva.replaceChildren();
    if (formularios.length === 0) {
      nueva.append(
        el(
          'p',
          'vacio',
          descargando
            ? 'Descargando formularios…'
            : 'No hay formularios descargados. Conéctate y pulsa «Actualizar formularios». Si no aparece ninguno, no tienes formularios asignados.',
        ),
      );
    }
    for (const f of formularios) {
      const b = el('button', 'btn btn-acento btn-bloque');
      b.type = 'button';
      b.insertAdjacentHTML('beforeend', iconoMas(14));
      b.append(el('span', undefined, f.nombre));
      b.addEventListener('click', () => void nuevaFicha(f));
      nueva.append(b);
    }
    const act = el('button', 'btn btn-suave btn-mini');
    act.type = 'button';
    act.disabled = descargando;
    act.insertAdjacentHTML('beforeend', iconoSync(14));
    act.append(el('span', undefined, 'Actualizar formularios'));
    act.addEventListener('click', () => void descargar(true));
    nueva.append(act);
    if (estadoDescarga) nueva.append(el('p', 'nota', estadoDescarga));
  }

  // Control de una alerta (puede ser de otro técnico, así que no está en el dispositivo): chincheta coral temporal y detalle de solo lectura desde la nube.
  let pinAlerta: L.Marker | null = null;
  let vistaAlerta: VistaDetalle | null = null;
  const hojaAlerta = crearHoja({
    boton: document.createElement('button'),
    titulo: 'Control en alerta',
    alCerrar: () => {
      vistaAlerta?.liberar();
      vistaAlerta = null;
    },
  });
  async function abrirDetalleAlerta(idRegistro: string): Promise<void> {
    hojaAlerta.cuerpo.replaceChildren(el('p', 'nota', 'Cargando…'));
    hojaAlerta.abrir();
    try {
      const d = await detalleRegistro(idRegistro);
      vistaAlerta?.liberar();
      vistaAlerta = crearFichaDetalle(d, { alVolver: () => hojaAlerta.cerrar(), alVerArea: () => null, textoVolver: 'Cerrar' });
      hojaAlerta.cuerpo.replaceChildren(vistaAlerta.elemento);
    } catch (e) {
      hojaAlerta.cuerpo.replaceChildren(el('p', 'nota', e instanceof Error ? e.message : 'No se pudo cargar el control. Revisa la conexión.'));
    }
  }
  function mostrarPinAlerta(a: { id_registro: string; lat: number; lon: number }): void {
    pinAlerta?.remove();
    pinAlerta = L.marker([a.lat, a.lon], { icon: iconoPin('var(--coral)'), title: 'Control en alerta', keyboard: false })
      .on('click', () => void abrirDetalleAlerta(a.id_registro))
      .addTo(mapa);
  }
  /** Alertas pendientes, arriba del todo (solo si las hay). Tocar una lleva al punto; la X borra la alerta, no la ficha. */
  const cuentaDock = el('span', 'dock-cuenta');
  cuentaDock.hidden = true;
  opts.botonFichas.append(cuentaDock);
  function pintarAlertas(): void {
    const lista = alertasPendientes();
    cuentaDock.hidden = lista.length === 0;
    cuentaDock.textContent = lista.length > 99 ? '99+' : String(lista.length);
    if (lista.length === 0) return;
    const sec = el('section', 'alertas-seccion');
    sec.append(el('h3', 'etiqueta-sec', `Alertas · ${lista.length}`));
    for (const a of lista) {
      const fila = el('div', 'alerta-fila');
      const ir = el('button', 'alerta-ir');
      ir.type = 'button';
      ir.append(el('span', 'campana-titulo', resumenAlerta(a)), el('span', 'nota', detalleAlerta(a)));
      ir.addEventListener('click', () => {
        if (a.lat === null || a.lon === null) return void mostrarAviso('Este control no tiene posición GPS.', 'error');
        panel.plegar();
        irA(a);
        resaltar(a);
        mostrarPinAlerta({ id_registro: a.id_registro, lat: a.lat, lon: a.lon });
      });
      const x = el('button', 'btn-icono');
      x.type = 'button';
      x.title = 'Borrar la alerta (la ficha se conserva)';
      x.setAttribute('aria-label', 'Borrar la alerta');
      x.innerHTML = iconoCerrar(16);
      x.addEventListener('click', () => void descartarAlerta(a.id).catch((e: unknown) => mostrarAviso(e instanceof Error ? e.message : 'No se pudo borrar.', 'error')));
      fila.append(ir, x);
      sec.append(fila);
    }
    raiz.append(sec);
  }
  suscribirAlertas(() => pintar());

  function pintar(): void {
    pintarNueva();
    const nombreDe = (r: RegistroLocal) => formularios.find((f) => f.id_formulario === r.id_formulario)?.nombre ?? r.id_formulario;
    raiz.replaceChildren();
    pintarAlertas();

    const pendientes = registros.filter((r) => r.estado === 'COMPLETO' && r.pendienteNube).length;
    const visible = gestor.nubeDisponible && navigator.onLine && (pendientes > 0 || enviando);
    btnPend.hidden = !visible;
    if (visible) {
      btnPend.disabled = enviando;
      btnPend.classList.toggle('enviando', enviando);
      btnPend.innerHTML = iconoSync(14);
      btnPend.append(el('span', undefined, enviando ? 'Enviando…' : `${pendientes} sin enviar`));
      btnPend.title = 'Enviar las fichas pendientes ahora';
      btnPend.setAttribute('aria-label', enviando ? 'Enviando fichas' : `${pendientes} ficha${pendientes === 1 ? '' : 's'} sin enviar. Pulsa para enviarlas ahora`);
    }
    if (fichas.length === 0) {
      raiz.append(el('p', 'vacio', 'Aún no hay fichas. Crea una con «+ Control».'));
      return;
    }
    const visibles = fichas.filter(cumpleFecha);
    if (visibles.length === 0) {
      raiz.append(el('p', 'vacio', 'Ninguna ficha en estas fechas.'));
      return;
    }
    raiz.append(el('p', 'nota', `${visibles.length} de ${fichas.length} ficha${fichas.length === 1 ? '' : 's'}${visibles.length > MAX_FILAS ? ` · se muestran las ${MAX_FILAS} más recientes: afina el filtro` : ''}`));
    const lista = el('div', 'lista-div');
    for (const r of visibles.slice(0, MAX_FILAS)) {
      const fila = el('div', 'fila');
      const abrir = el('button', 'ficha-item');
      abrir.type = 'button';
      const cuadricula = typeof r.valores['cuadricula'] === 'string' && r.valores['cuadricula'] ? ` · cuadrícula ${r.valores['cuadricula']}` : '';
      const linea1 = el('div', 'fila-nombre');
      const nube = iconoNubeDe(r);
      if (nube) linea1.append(nube);
      linea1.append(`${r.nombre_punto || idControl(r)}${cuadricula}`);
      const sinPos = r.lat === null || r.lon === null;
      const linea2 = el('div', 'fila-sub', `${nombreDe(r)} · ${fechaCorta(r.modificado)}`);
      abrir.append(linea1, linea2);
      if (sinPos) abrir.append(el('div', 'ficha-sinpos', 'Sin posición GPS · se abre al tocarla'));
      abrir.title = sinPos ? 'Abrir la ficha' : 'Ir al punto en el mapa';
      abrir.addEventListener('click', () => llevarA(r));
      const der = el('div', 'fila-der');
      const [claseChip, textoChip] = chipDe(r);
      const envio = chipEnvioDe(r);
      const chips = el('div', 'fila-chips');
      if (envio) chips.append(el('span', `chip-estado ${envio[0]}`, envio[1]));
      chips.append(el('span', `chip-estado ${claseChip}`, textoChip));
      der.append(chips);
      const borrar = el('button', 'btn-icono peligro');
      borrar.type = 'button';
      borrar.title = 'Borrar la ficha';
      borrar.setAttribute('aria-label', 'Borrar la ficha');
      borrar.innerHTML = iconoPapelera(16);
      borrar.addEventListener('click', () => confirmarBorrar(r));
      // Una ficha validada no se borra desde la app: hay que reabrirla (pasa a Completa) desde la web
      if (puede('eliminar_fichas') && r.estado !== 'VALIDADO') der.append(borrar);
      const verFicha = el('button', 'btn-icono');
      verFicha.type = 'button';
      verFicha.title = 'Abrir la ficha';
      verFicha.setAttribute('aria-label', 'Abrir la ficha');
      verFicha.innerHTML = iconoFicha(18);
      verFicha.addEventListener('click', () => void abrirFicha(r));
      fila.append(verFicha, abrir, der);
      lista.append(fila);
    }
    raiz.append(lista);
  }

  // Sin permiso para rellenar fichas, los botones ni se ofrecen (dock.ts); por si acaso, el menú no se abre.
  boton.addEventListener('click', (ev) => {
    if (!puede('rellenar_formularios')) {
      ev.stopImmediatePropagation();
      mostrarAviso('No tienes permiso para rellenar fichas.', 'error');
    }
  }, true);

  // Descarga y envío automáticos: al arrancar, al recuperar la conexión y al volver a la app (con un mínimo entre vueltas).
  const auto = () => {
    void traerNube();
    void descargar(false).then(() => enviar('auto'));
  };
  window.addEventListener('online', auto);
  window.addEventListener('offline', () => pintar());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') auto();
  });
  window.setTimeout(auto, 2000);
}
