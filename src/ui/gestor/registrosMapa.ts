import { puede } from '@/domain/permisos';
import L from 'leaflet';
import { detalleRegistro, lecturaDisponible, listarRegistros, type DetalleNube, type OpcionesFiltro, type ResumenRegistro } from '@/data/api/lecturaApi';
import { describirRespuestas, etiquetaRegistro } from '@/domain/formularios/detalle';
import { FORMULARIOS } from '@/config';
import { controlesVisibles, desdeVentana, EVENTO_VENTANA, fijarControlesVisibles } from '@/domain/ventanaControles';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoFiltros, iconoSync } from '@/ui/shared/iconos';
import { COLOR_ESTADO_FICHA, iconoPin, type MapaApp } from '@/ui/shared/mapa';
import { crearFichaDetalle, type VistaDetalle } from './fichaDetalle';
import { cargadoBasta, copiarFiltros, crearBarraFiltros, crearFiltros, cumpleFiltros, filtrosPuestos, restablecerFiltros, type BarraFiltros } from './filtrosRegistros';
import { abrirHistorial } from './historialFicha';
import type { PanelLateral } from './panelLateral';
import { estadoVacio } from './vacio';

type Estado = ResumenRegistro['estado'];

const ESTADOS: Array<{ id: Estado; texto: string; color: string }> = [
  { id: 'BORRADOR', texto: 'Borrador', color: COLOR_ESTADO_FICHA.BORRADOR },
  { id: 'COMPLETO', texto: 'Completa', color: COLOR_ESTADO_FICHA.COMPLETO },
  { id: 'VALIDADO', texto: 'Validada', color: COLOR_ESTADO_FICHA.VALIDADO },
];
const colorDe = (e: Estado): string => ESTADOS.find((x) => x.id === e)?.color ?? 'var(--acento)';
const MAX_EN_LISTA = 100;
const PANEL_ANCHO = 360 + 14; // --g-panel + --margen

/** Los trazos de Leaflet necesitan un color real: se resuelve el token (`var(--acento)`) con el tema actual. */
function color(token: string): string {
  const m = /^var\((--[\w-]+)\)$/.exec(token);
  return m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]!).trim() || token : token;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}


/**
 * Los registros de la nube sobre el mapa del gestor: una chincheta por registro (color = estado) y, en el panel derecho,
 * los filtros con la lista y, al elegir uno (en el mapa o en la lista), su ficha con las respuestas, las fotos y las áreas
 * dibujadas por especie (que también se pintan en el mapa).
 */
export function montarRegistrosMapa(opts: {
  app: MapaApp;
  panel: PanelLateral;
  detalle: PanelLateral;
  fijarFiltrosActivos: (n: number) => void;
}): { abrirRegistro(id: string): void; visibles(): ResumenRegistro[]; opciones(): OpcionesFiltro; soloPuntos(): boolean } {
  const { app, panel, detalle } = opts;
  const mapa = app.map;

  const pines = L.layerGroup().addTo(mapa);
  const areas = L.layerGroup().addTo(mapa);
  /** Polígonos de la ficha abierta, por clave «bloque|fila|pregunta» (la misma que usa la ficha para su botón «Ver»). */
  const poligonos = new Map<string, L.Polygon>();
  let areaResaltada: string | null = null;
  let registros: ResumenRegistro[] = [];
  let opciones: OpcionesFiltro = { especies: [], estadios: [] };
  let barra: BarraFiltros | null = null;
  let contResultados: HTMLElement | null = null;
  let truncado = false;
  let cargando = false;
  let errorCarga: string | null = null;
  let ultimaCarga: Date | null = null;
  let primeraVez = true;
  /** Desde qué día se descargó lo que hay en `registros` ('' = todo); null = aún nada. */
  let cargadoDesde: string | null = null;
  const filtros = crearFiltros();

  // Detalle abierto (null = se ve la lista con los filtros)
  let seleccion: { id: string; detalle: DetalleNube | null; error: string | null; vista: VistaDetalle | null } | null = null;
  let numeroPeticion = 0; // ignora respuestas antiguas si se pulsa otro registro mientras carga

  const dia = (iso: string): string => iso.slice(0, 10);
  const visibles = (): ResumenRegistro[] => registros.filter((r) => cumpleFiltros(r, filtros));
  const filtrosActivos = (): number => filtrosPuestos(filtros);

  // ── Mapa ──
  /** Aviso a los polígonos de control (otro módulo) de que lo visible ha cambiado: se pintan si tienen algún punto a la vista. */
  const avisarVisibles = (): void => void window.dispatchEvent(new CustomEvent('spcam:registros-visibles'));
  function pintarPines(lista: ResumenRegistro[]): void {
    pines.clearLayers();
    if (filtros.tipo === 'AREAS') {
      avisarVisibles(); // solo áreas: ninguna chincheta, pero las áreas se repintan
      return;
    }
    if (!controlesVisibles()) return; // capa «Controles / Prospecciones» apagada: no se pinta nada
    for (const r of lista) {
      if (r.lat === null || r.lon === null) continue;
      const densidad = r.densidad_ind_m2 === null ? '' : ` · ${r.densidad_ind_m2.toLocaleString('es-ES', { maximumFractionDigits: 2 })} ind/m²`;
      L.marker([r.lat, r.lon], { icon: iconoPin(colorDe(r.estado)), title: `${etiquetaRegistro(r)}${densidad}`, keyboard: false })
        .on('click', () => void seleccionar(r.id))
        .addTo(pines);
    }
    avisarVisibles();
  }
  function encuadrar(lista: ResumenRegistro[]): void {
    const pts = lista.filter((r) => r.lat !== null && r.lon !== null).map((r) => L.latLng(r.lat as number, r.lon as number));
    if (pts.length) encajar(L.latLngBounds(pts), 14, 80);
  }
  /** Encuadra sin que el panel abierto (a la derecha) tape lo encuadrado. */
  function encajar(caja: L.LatLngBounds, maxZoom: number, margen: number): void {
    const derecha = panel.abierta || detalle.abierta ? PANEL_ANCHO + margen : margen;
    mapa.fitBounds(caja, { paddingTopLeft: [margen, margen], paddingBottomRight: [derecha, margen], maxZoom, animate: false });
  }
  const estiloArea = (resaltada: boolean | null): L.PathOptions => {
    // resaltada: true = la elegida; false = las demás mientras hay una elegida; null = ninguna elegida
    const base = color('var(--acento)');
    return resaltada
      ? { color: color('var(--ambar)'), weight: 4, fillColor: color('var(--ambar)'), fillOpacity: 0.4 }
      : { color: base, weight: resaltada === false ? 1.5 : 2, fillColor: base, fillOpacity: resaltada === false ? 0.06 : 0.2 };
  };
  /** Resalta un área (y encuadra el mapa en ella); pulsarla otra vez la suelta. Devuelve la clave activa o null. */
  function resaltarArea(clave: string): string | null {
    areaResaltada = areaResaltada === clave ? null : clave;
    for (const [k, p] of poligonos) p.setStyle(estiloArea(areaResaltada === null ? null : k === areaResaltada));
    const p = areaResaltada ? poligonos.get(areaResaltada) : null;
    if (p) {
      p.bringToFront();
      encajar(p.getBounds(), 19, 100);
    }
    return areaResaltada;
  }
  function pintarAreas(d: DetalleNube | null): void {
    areas.clearLayers();
    poligonos.clear();
    areaResaltada = null;
    if (!d) return;
    const r = d.registro;
    if (r.lat !== null && r.lon !== null) {
      // Anillo de la posición del registro elegido
      L.circleMarker([r.lat, r.lon], { radius: 17, color: color(colorDe(r.estado)), weight: 3, fill: false, interactive: false }).addTo(areas);
    }
    if (!d.definicion) return;
    const cajas: L.LatLng[] = [];
    for (const b of describirRespuestas(d.definicion, d.respuestas)) {
      for (const f of b.filas) {
        for (const c of f.campos) {
          if (!c.poligono) continue;
          const nombre = f.campos.find((x) => x.codigo === 'especie')?.valor ?? (f.numero === null ? c.texto : `Especie ${f.numero}`);
          const pts = c.poligono.map((v) => L.latLng(v.lat, v.lon));
          cajas.push(...pts);
          const pol = L.polygon(pts, estiloArea(null))
            .bindTooltip(`${c.texto} · ${nombre} · ${c.valor}`, { sticky: true })
            .addTo(areas);
          poligonos.set(`${b.codigo}|${f.numero ?? 0}|${c.codigo}`, pol);
        }
      }
    }
    if (cajas.length) encajar(L.latLngBounds(cajas), 19, 100);
  }
  function centrar(r: ResumenRegistro | DetalleNube['registro']): void {
    if (r.lat === null || r.lon === null) return;
    mapa.setView([r.lat, r.lon], Math.max(mapa.getZoom(), FORMULARIOS.zoomAlAbrir), { animate: false });
    if (panel.abierta || detalle.abierta) mapa.panBy([PANEL_ANCHO / 2, 0], { animate: false }); // el punto queda en el centro de lo que se ve, no tapado por el panel
  }

  // ── Panel ──
  function limpiarSeleccion(): void {
    numeroPeticion++;
    seleccion?.vista?.liberar();
    seleccion = null;
    areas.clearLayers();
    detalle.cuerpo.replaceChildren();
  }
  // La X de la ficha la cierra y deja el mapa limpio (sin las áreas de ese registro)
  detalle.alCambiar((abierto) => {
    if (!abierto && seleccion) limpiarSeleccion();
  });

  async function seleccionar(id: string): Promise<void> {
    const mia = ++numeroPeticion;
    seleccion?.vista?.liberar();
    const resumen = registros.find((r) => r.id === id);
    seleccion = { id, detalle: null, error: null, vista: null };
    if (resumen) centrar(resumen);
    detalle.abrir();
    pintarDetalle();
    try {
      const d = await detalleRegistro(id);
      if (mia !== numeroPeticion || !seleccion) return;
      seleccion.detalle = d;
      seleccion.vista = crearFichaDetalle(d, { alVolver: volver, alVerArea: resaltarArea, alEditar: puede('editar_fichas_ajenas') ? () => window.dispatchEvent(new CustomEvent('spcam:editar-registro', { detail: id })) : undefined, alHistorial: puede('ver_historial_ficha') ? () => void abrirHistorial(id, { alCambiar: () => window.dispatchEvent(new CustomEvent('spcam:registros-cambiados')) }) : undefined });
      pintarAreas(d);
      if (d.registro.lat !== null && !areas.getLayers().some((l) => l instanceof L.Polygon)) centrar(d.registro);
    } catch (e) {
      if (mia !== numeroPeticion || !seleccion) return;
      seleccion.error = e instanceof Error ? e.message : 'No se pudo cargar el registro.';
    }
    pintarDetalle();
  }

  function volver(): void {
    limpiarSeleccion();
    detalle.cerrar();
  }

  function pintarDetalle(): void {
    const s = seleccion;
    detalle.cuerpo.replaceChildren();
    if (!s) return;
    if (s.vista) {
      detalle.cuerpo.append(s.vista.elemento);
      detalle.cuerpo.scrollTop = 0;
      return;
    }
    const cab = el('div', 'det-cab');
    const atras = el('button', 'btn btn-suave btn-mini', '‹ Registros');
    atras.type = 'button';
    atras.addEventListener('click', volver);
    cab.append(atras);
    detalle.cuerpo.append(cab);
    if (s.error) {
      const reintentar = el('button', 'btn btn-suave', 'Reintentar');
      reintentar.type = 'button';
      reintentar.addEventListener('click', () => void seleccionar(s.id));
      detalle.cuerpo.append(el('p', 'nota', s.error), reintentar);
    } else {
      detalle.cuerpo.append(el('p', 'nota', 'Cargando el registro…'));
    }
  }

  function pintarLista(): void {
    const cab = el('div', 'seccion-cab');
    cab.append(el('h3', 'etiqueta-sec', 'Registros'));
    const act = el('button', 'btn btn-suave btn-mini');
    act.type = 'button';
    act.disabled = cargando;
    act.insertAdjacentHTML('beforeend', iconoSync(14));
    act.append(el('span', undefined, cargando ? 'Cargando…' : 'Actualizar'));
    act.addEventListener('click', () => void cargar(true));
    cab.append(act);
    panel.cuerpo.append(cab);

    if (!lecturaDisponible) {
      panel.cuerpo.append(estadoVacio({ icono: iconoFiltros(28), titulo: 'Sin conexión con la nube', texto: 'Esta versión no tiene configurado el inicio de sesión.' }));
      return;
    }
    if (!controlesVisibles()) {
      const encender = el('button', 'btn btn-acento btn-bloque', 'Encender la capa');
      encender.type = 'button';
      encender.addEventListener('click', () => fijarControlesVisibles(true));
      panel.cuerpo.append(el('p', 'nota', 'La capa «Controles / Prospecciones» está apagada: no se descargan ni se pintan controles. Enciéndela desde Capas.'), encender);
      return;
    }
    if (errorCarga) {
      panel.cuerpo.append(el('p', 'nota', errorCarga));
      return;
    }
    if (!ultimaCarga) {
      panel.cuerpo.append(el('p', 'nota', 'Cargando los registros…'));
      return;
    }
    if (registros.length === 0) {
      panel.cuerpo.append(estadoVacio({ icono: iconoFiltros(28), titulo: 'Sin registros', texto: 'Cuando los técnicos envíen fichas, aparecerán aquí y en el mapa.' }));
      return;
    }

    // Una sola fila de filtros (cada uno con su desplegable) y debajo los resultados
    barra = crearBarraFiltros({ filtros, registros, opciones, alCambiar: aplicarFiltros });
    contResultados = el('div', 'filtros-resultados');
    panel.cuerpo.append(barra.elemento, contResultados);
    pintarResultados();
  }

  /** La nota de resultados, el botón hacia Datos y la lista. No toca la barra (así sus desplegables no se cierran al elegir). */
  function pintarResultados(): void {
    const cont = contResultados;
    if (!cont || !ultimaCarga) return;
    cont.replaceChildren();
    const lista = visibles();
    if (filtrosActivos() > 0) {
      const limpiar = el('button', 'btn btn-suave btn-mini', 'Quitar filtros');
      limpiar.type = 'button';
      limpiar.addEventListener('click', () => {
        restablecerFiltros(filtros);
        barra?.actualizar();
        aplicarFiltros();
      });
      cont.append(limpiar);
    }
    const hora = ultimaCarga.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const aviso = truncado ? ' · hay más registros de los que se cargan; afina con la fecha' : '';
    cont.append(el('p', 'nota', `${lista.length} de ${registros.length} registros · actualizado a las ${hora}${aviso}`));
    if (lista.length > 0) {
      const aDatos = el('button', 'btn btn-acento btn-bloque');
      aDatos.type = 'button';
      aDatos.style.margin = '14px 0 16px';
      aDatos.textContent = `Ver ${lista.length === 1 ? 'este control' : `estos ${lista.length}`} en la pestaña Datos`;
      aDatos.addEventListener('click', () => window.dispatchEvent(new CustomEvent('spcam:ver-en-datos', { detail: copiarFiltros(filtros) })));
      cont.append(aDatos);
    }
    const ul = el('div', 'lista-div');
    for (const r of lista.slice(0, MAX_EN_LISTA)) {
      const fila = el('button', 'fila');
      fila.type = 'button';
      const izq = el('div', 'fila-izq');
      const textos = el('div');
      textos.append(el('div', 'fila-nombre', etiquetaRegistro(r)), el('div', 'fila-sub', `${dia(r.fecha_hora)} · ${r.tecnico_nombre}`));
      izq.append(textos);
      const der = el('div', 'fila-der');
      const [clase, texto] = r.estado === 'BORRADOR' ? ['borrador', 'Borrador'] : r.estado === 'VALIDADO' ? ['enviada', 'Validada'] : ['completo', 'Completa'];
      der.append(el('span', `chip-estado ${clase}`, texto));
      fila.append(izq, der);
      fila.addEventListener('click', () => void seleccionar(r.id));
      ul.append(fila);
    }
    cont.append(ul);
    if (lista.length > MAX_EN_LISTA) cont.append(el('p', 'nota', `Se muestran los ${MAX_EN_LISTA} más recientes. Todos están en el mapa.`));
    if (lista.length === 0) cont.append(el('p', 'nota', 'Ningún registro cumple los filtros.'));
  }

  function pintarPanel(): void {
    const scroll = panel.cuerpo.scrollTop;
    panel.cuerpo.replaceChildren();
    pintarLista();
    panel.cuerpo.scrollTop = scroll;
  }

  function aplicarFiltros(): void {
    // Si se amplía la fecha hacia atrás de lo descargado, se vuelve a pedir a la nube (la web solo baja la ventana pedida)
    if (cargadoDesde !== null && !cargadoBasta(cargadoDesde, filtros)) {
      void cargar(false);
      return;
    }
    const lista = visibles();
    pintarPines(lista);
    opts.fijarFiltrosActivos(filtrosActivos());
    // Si el registro abierto queda fuera de los filtros, sigue abierto (se ve su ficha); solo cambian las chinchetas y los resultados
    pintarResultados();
  }

  async function cargar(manual: boolean): Promise<void> {
    if (cargando || !lecturaDisponible || !controlesVisibles()) return;
    cargando = true;
    errorCarga = null;
    pintarPanel();
    try {
      const pedido = filtros.desde;
      const r = await listarRegistros(pedido);
      cargadoDesde = pedido;
      registros = r.registros;
      truncado = r.truncado;
      opciones = r.opciones;
      ultimaCarga = new Date();
      if (seleccion && !registros.some((r) => r.id === seleccion!.id)) volver(); // el que se miraba ya no existe (borrado)
      pintarPines(visibles());
      if (primeraVez || manual) {
        // Al abrir, el mapa se acerca a los registros; al actualizar a mano, solo si no se está mirando uno
        if (!seleccion) encuadrar(visibles());
      }
      primeraVez = false;
      if (manual) mostrarAviso(`${registros.length} registros cargados.`);
    } catch (e) {
      errorCarga = e instanceof Error ? e.message : 'No se pudieron cargar los registros.';
      if (manual) mostrarAviso(errorCarga, 'error');
    } finally {
      cargando = false;
      pintarPanel();
    }
    // Mientras se descargaba pudo ampliarse la fecha: se completa con otra descarga
    if (!errorCarga && cargadoDesde !== null && !cargadoBasta(cargadoDesde, filtros)) void cargar(false);
  }

  pintarPanel();
  void cargar(false);
  // Ajuste «Controles al abrir» o interruptor de la capa «Controles / Prospecciones»
  let visibleAntes = controlesVisibles();
  let desdeAntes = desdeVentana();
  window.addEventListener(EVENTO_VENTANA, () => {
    const visible = controlesVisibles();
    const encendida = visible && !visibleAntes;
    visibleAntes = visible;
    const desde = desdeVentana();
    if (desde !== desdeAntes) {
      desdeAntes = desde;
      filtros.desde = desde; // el ajuste vuelve a mandar sobre la fecha del filtro (los demás filtros no se tocan)
    }
    barra?.actualizar();
    if (!visible) {
      pintarPines([]);
      opts.fijarFiltrosActivos(filtrosActivos());
      pintarPanel();
    } else if (encendida || cargadoDesde === null || !cargadoBasta(cargadoDesde, filtros)) {
      void cargar(false);
    } else {
      aplicarFiltros();
    }
  });
  // Cambios hechos en la pestaña Datos (borrar, validar…): se recarga la lista y las chinchetas
  window.addEventListener('spcam:registros-cambiados', () => {
    void cargar(false).then(() => {
      if (seleccion) void seleccionar(seleccion.id); // la ficha que se está mirando se vuelve a leer (puede haberse editado)
    });
  });
  return { abrirRegistro: (id) => void seleccionar(id), visibles, opciones: () => opciones, soloPuntos: () => filtros.tipo === 'PUNTOS' };
}
