import L from 'leaflet';
import { FORMULARIOS } from '@/config';
import { crearGestorFormularios, idControl, type FormularioLocal, type GestorFormularios, type RegistroLocal } from '@/domain/formularios';
import { puede } from '@/domain/permisos';
import { EVENTO_VENTANA, fichaVisibleEnMapa, fijarControlesVisibles } from '@/domain/ventanaControles';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoMas, iconoPapelera, iconoSync } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';
import { iconoPin } from '@/ui/shared/mapa';
import { crearHoja } from '@/ui/shared/superficies';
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

/**
 * «Fichas de muestreo»: lista de las fichas guardadas en el dispositivo, botón para crear una nueva
 * (de los formularios asignados, ya descargados) y para actualizar los formularios desde la nube.
 */
export function montarPanelFichas(opts: {
  boton: HTMLElement;
  mapa: L.Map;
  gestor?: GestorFormularios;
  /** Mientras se dibuja un área, tocar una geometría del mapa no debe abrir su ventana de atributos. */
  suspenderConsulta?: (suspendida: boolean) => void;
}): void {
  const { boton, mapa } = opts;
  const gestor = opts.gestor ?? crearGestorFormularios();
  const aviso = el('button'); // la hoja necesita un botón propio; el del dock lo gestionamos aquí (hay que comprobar el permiso)
  aviso.hidden = true;
  const dibujo = montarDibujoArea({ mapa, suspenderConsulta: opts.suspenderConsulta });
  const editor = montarEditorFicha({ gestor, dibujo });
  let descargando = false;
  let enviando = false;
  let ultimoEnvio = 0;
  let ultimaDescarga = 0;
  let estadoDescarga = '';
  let formularios: FormularioLocal[] = [];
  let registros: RegistroLocal[] = [];

  const hoja = crearHoja({ boton: aviso, titulo: 'Fichas de muestreo', alAbrir: () => void refrescar() });
  const raiz = el('div', 'fichas-lista');
  hoja.cuerpo.append(raiz);

  // Pinpoints: una chincheta por cada ficha con posición (ámbar = borrador, verde = completa). Al pulsarla se abre la ficha.
  const pines = L.layerGroup().addTo(mapa);
  function pintarPines(): void {
    pines.clearLayers();
    for (const r of registros) {
      if (r.lat === null || r.lon === null || !fichaVisibleEnMapa(r)) continue; // capa apagada o fuera de la ventana de fechas
      const color = r.estado === 'COMPLETO' ? 'var(--acento)' : 'var(--ambar)';
      L.marker([r.lat, r.lon], { icon: iconoPin(color), title: idControl(r), keyboard: false })
        .on('click', () => void abrirFicha(r))
        .addTo(pines);
    }
  }
  /** Acerca el mapa al punto de la ficha (sin alejarlo si ya está más cerca). */
  function irA(r: RegistroLocal): void {
    if (r.lat === null || r.lon === null) return;
    mapa.setView([r.lat, r.lon], Math.max(mapa.getZoom(), FORMULARIOS.zoomAlAbrir));
  }

  // Al cerrar la ficha sin completarla se vuelve a la lista; al completarla se cierra todo y se ve la chincheta en el mapa.
  editor.alCerrar((r) => {
    if (r) irA(r);
    hoja.abrir();
    void refrescar();
  });
  editor.alCompletar((r) => {
    fijarControlesVisibles(true); // la ficha recién completada debe verse en el mapa aunque la capa estuviera apagada
    hoja.cerrar();
    irA(r);
    void enviar('tras-completar');
  });
  gestor.suscribir(() => void refrescar());
  window.addEventListener(EVENTO_VENTANA, pintarPines); // ajuste «Controles al abrir» o interruptor de la capa
  void refrescar();

  async function refrescar(): Promise<void> {
    [formularios, registros] = await Promise.all([gestor.formulariosDisponibles(), gestor.listarRegistros()]);
    pintarPines();
    pintar();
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

  async function abrirFicha(r: RegistroLocal): Promise<void> {
    const todos = await gestor.listarFormularios();
    const f = todos.find((x) => x.id_formulario === r.id_formulario && x.version === r.version);
    if (!f) {
      mostrarAviso('Falta la versión del formulario con la que se hizo esta ficha. Actualiza los formularios con conexión.', 'error');
      return;
    }
    irA(r);
    editor.abrir(r, f);
  }

  async function nuevaFicha(f: FormularioLocal): Promise<void> {
    const r = await gestor.nuevoRegistro(f);
    editor.abrir(r, f);
  }

  function confirmarBorrar(r: RegistroLocal): void {
    const v = abrirModal({
      etiqueta: 'Ficha de muestreo',
      titulo: '¿Borrar esta ficha?',
      contenido: el('p', 'nota', r.estado === 'COMPLETO' || r.enviado_en
          ? 'Se borrará del dispositivo y de la nube (dejará de verse en la web). No se puede deshacer.'
          : 'Se borrará del dispositivo. No se puede deshacer.'),
      botones: [
        { texto: 'Cancelar' },
        {
          texto: 'Borrar',
          clase: 'coral',
          alPulsar: async () => {
            await gestor.borrarRegistro(r.id);
            v.cerrar();
            await refrescar();
          },
        },
      ],
    });
  }

  /** Clase y texto del chip de estado de una ficha. */
  function chipDe(r: RegistroLocal): [string, string] {
    if (r.estado !== 'COMPLETO') return ['borrador', 'Borrador'];
    if (!r.pendienteNube) return ['enviada', 'Enviada'];
    if (r.error_envio) return ['rechazada', 'No aceptada'];
    return ['pendiente', 'Sin enviar'];
  }

  function pintar(): void {
    const nombreDe = (r: RegistroLocal) => formularios.find((f) => f.id_formulario === r.id_formulario)?.nombre ?? r.id_formulario;
    raiz.replaceChildren();

    const cab = el('div', 'seccion-cab');
    cab.append(el('h3', 'etiqueta-sec', 'Nueva ficha'));
    const act = el('button', 'btn btn-suave btn-mini');
    act.type = 'button';
    act.disabled = descargando;
    act.insertAdjacentHTML('beforeend', iconoSync(14));
    act.append(el('span', undefined, 'Actualizar formularios'));
    act.addEventListener('click', () => void descargar(true));
    cab.append(act);
    raiz.append(cab);

    if (formularios.length === 0) {
      raiz.append(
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
      raiz.append(b);
    }
    if (estadoDescarga) raiz.append(el('p', 'nota', estadoDescarga));

    const cab2 = el('div', 'seccion-cab');
    cab2.append(el('h3', 'etiqueta-sec', 'Fichas en este dispositivo'));
    raiz.append(cab2);
    const pendientes = registros.filter((r) => r.estado === 'COMPLETO' && r.pendienteNube).length;
    if (gestor.nubeDisponible && (pendientes > 0 || enviando)) {
      const barra = el('div', 'fichas-envio');
      barra.append(el('span', 'nota', enviando ? 'Enviando fichas…' : `${pendientes} ficha${pendientes === 1 ? '' : 's'} sin enviar`));
      const bEnviar = el('button', 'btn btn-suave btn-mini');
      bEnviar.type = 'button';
      bEnviar.disabled = enviando;
      bEnviar.insertAdjacentHTML('beforeend', iconoSync(14));
      bEnviar.append(el('span', undefined, 'Enviar ahora'));
      bEnviar.addEventListener('click', () => void enviar('manual'));
      barra.append(bEnviar);
      raiz.append(barra);
    }
    if (registros.length === 0) {
      raiz.append(el('p', 'vacio', 'Aún no hay fichas. Crea una con el botón de arriba.'));
      return;
    }
    const lista = el('div', 'lista-div');
    for (const r of registros) {
      const fila = el('div', 'fila');
      const abrir = el('button', 'ficha-item');
      abrir.type = 'button';
      const cuadricula = typeof r.valores['cuadricula'] === 'string' && r.valores['cuadricula'] ? ` · cuadrícula ${r.valores['cuadricula']}` : '';
      const linea1 = el('div', 'fila-nombre', `${r.nombre_punto || idControl(r)}${cuadricula}`);
      const linea2 = el('div', 'fila-sub', `${nombreDe(r)} · ${fechaCorta(r.modificado)}`);
      abrir.append(linea1, linea2);
      abrir.addEventListener('click', () => void abrirFicha(r));
      const der = el('div', 'fila-der');
      const [claseChip, textoChip] = chipDe(r);
      der.append(el('span', `chip-estado ${claseChip}`, textoChip));
      const borrar = el('button', 'btn-icono peligro');
      borrar.type = 'button';
      borrar.title = 'Borrar la ficha';
      borrar.setAttribute('aria-label', 'Borrar la ficha');
      borrar.innerHTML = iconoPapelera(16);
      borrar.addEventListener('click', () => confirmarBorrar(r));
      der.append(borrar);
      fila.append(abrir, der);
      lista.append(fila);
    }
    raiz.append(lista);
  }

  boton.addEventListener('click', () => {
    if (!puede('rellenar_formularios')) {
      mostrarAviso('No tienes permiso para rellenar fichas.', 'error');
      return;
    }
    hoja.alternar();
  });

  // Descarga y envío automáticos: al arrancar, al recuperar la conexión y al volver a la app (con un mínimo entre vueltas).
  const auto = () => {
    void descargar(false).then(() => enviar('auto'));
  };
  window.addEventListener('online', auto);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') auto();
  });
  window.setTimeout(auto, 2000);
}
