import L from 'leaflet';
import { eliminarTrackNube, listarPosicionesNube, listarTracksNube, gpxDeTrackNube, type PosicionNube, type TrackNube } from '@/data/api/seguimientoApi';
import { puede } from '@/domain/permisos';
import { leerGpx } from '@/domain/tracks/gpx';
import { porTramos } from '@/domain/tracks/geo';
import { mostrarAviso } from '@/ui/shared/aviso';
import { entregarArchivo } from '@/data/files/compartir';
import { exportarCapa } from '@/data/files/exportarCapa';
import { iconoArchivoKml, iconoArchivoZip, iconoDescargar, iconoFiltros, iconoSync } from '@/ui/shared/iconos';
import type { MapaApp } from '@/ui/shared/mapa';
import type { CapaExtra } from '@/ui/shared/panelCapas';
import { abrirModal } from '@/ui/shared/modal';
import type { FeatureCollection } from 'geojson';
import { strToU8 } from 'fflate';
import { defFecha, defTecnicos, localISO, montarDesplegables, type DefFiltro } from './filtrosRegistros';

/**
 * Capas de seguimiento (web del gestor y móvil): «Recorridos» (los tracks cerrados que los técnicos suben solos, con filtro por días y
 * técnicos) y «Posición de técnicos» (la última posición que envía el móvil cada 5 min mientras graba un recorrido).
 * Viven en «Capas temáticas» como las demás: se eligen con la ruletita (casilla de cada capa) y se encienden con su interruptor.
 * Las posiciones se refrescan solas cada 5 min mientras la capa está visible, y también con el botón de actualizar.
 * Posición: verde = en línea (graba y ha enviado hace menos de 15 min); gris = sin conexión.
 */
const CADA_MS = 5 * 60_000;
const MAX_TRACKS_DIBUJADOS = 100;
const SIMULTANEOS = 4;
/** A partir de aquí la posición se considera «vieja» (se pinta apagada) */
const VIEJA_MS = 15 * 60_000;
/** Técnico sin conexión: grabando hace más de 15 min o con el recorrido terminado. */
const GRIS_SIN_CONEXION = '#8a8f98';
const PALETA = ['#e4572e', '#17bebb', '#ffc914', '#76b041', '#7b5cd6', '#f28cb1', '#2e86ab', '#c1666b'];

/** Un token de color del tema (--ok…) como valor real, para pintar iconos SVG. */
function colorToken(token: string, defecto: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || defecto;
}

/** Color estable por técnico: el mismo en recorridos y posiciones, y el mismo siempre. */
export function colorTecnico(email: string): string {
  let h = 0;
  for (const c of email.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETA[h % PALETA.length]!;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
function boton(titulo: string, svg: string, alPulsar: () => void): HTMLButtonElement {
  const b = el('button', 'btn-icono');
  b.type = 'button';
  b.title = titulo;
  b.setAttribute('aria-label', titulo);
  b.innerHTML = svg;
  b.addEventListener('click', alPulsar);
  return b;
}
function nombreIr(texto: string, titulo: string, alPulsar: () => void): HTMLButtonElement {
  const b = el('button', 'fila-nombre', texto);
  b.type = 'button';
  b.title = titulo;
  b.addEventListener('click', alPulsar);
  return b;
}
function interruptor(aria: string, alCambiar: (v: boolean) => void): HTMLLabelElement & { input: HTMLInputElement } {
  const caja = el('label', 'interruptor');
  const input = el('input');
  input.type = 'checkbox';
  input.setAttribute('aria-label', aria);
  input.addEventListener('change', () => alCambiar(input.checked));
  caja.append(input, el('span', 'interruptor-pista'));
  return Object.assign(caja, { input });
}
const hora = (d: Date): string => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const fechaHora = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const km = (m: number | null): string => (m === null ? '' : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
function hace(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 1) return 'hace menos de 1 min';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `hace ${h} h ${min % 60} min` : `hace ${Math.floor(h / 24)} d`;
}
/** Icono de técnico: círculo con un busto, para distinguirlo de las chinchetas de los controles. */
function iconoTecnico(color: string): L.DivIcon {
  return L.divIcon({
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 34 34" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))"><circle cx="17" cy="17" r="15" fill="${color}" stroke="white" stroke-width="2"/><circle cx="17" cy="13" r="4.6" fill="white"/><path d="M8.5 25.5c0-4.7 3.8-7.5 8.5-7.5s8.5 2.8 8.5 7.5z" fill="white"/></svg>`,
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}
function tooltip(lineas: string[]): HTMLElement {
  const d = el('div');
  lineas.forEach((t, i) => d.append(...(i ? [document.createElement('br')] : []), document.createTextNode(t)));
  return d;
}

/** Las dos capas de seguimiento, listas para ofrecerlas en «Capas temáticas» (vacío si el usuario no tiene permiso para el mapa). */
export function crearCapasSeguimiento(opts: { app: MapaApp }): CapaExtra[] {
  if (!puede('ver_recorridos_guardados') && !puede('ver_posiciones_otros')) return [];
  const mapa = opts.app.map;

  // Cada capa dibuja sus filas en su propio contenedor; el panel de capas lo coloca en «Capas temáticas» y lo oculta si se quita de la lista
  const contT = el('div');
  const contP = el('div');

  const aviso = (e: unknown): void => mostrarAviso(e instanceof Error ? e.message : String(e), 'error');

  // ───────────────────────── Recorridos ─────────────────────────
  const grupoTracks = L.layerGroup();
  const filtros = { tecnicos: new Set<string>(), desde: localISO(new Date(Date.now() - 7 * 86_400_000)), hasta: '' };
  let tracks: TrackNube[] = [];
  let truncadoNube = false;
  let tracksOn = false;
  let ronda = 0;
  const cacheGpx = new Map<string, Array<Array<[number, number]>>>();

  const filaT = el('div', 'fila');
  const izqT = el('div', 'fila-izq');
  const puntoT = el('span', 'punto');
  puntoT.style.background = PALETA[0]!;
  puntoT.style.boxShadow = `0 0 0 2px ${PALETA[0]!}`;
  izqT.append(puntoT, nombreIr('Recorridos de técnicos', 'Ir a los recorridos', () => encuadrarTracks()));
  const derT = el('div', 'fila-der');
  const barraT = el('div', 'filtros-barra seg-barra');
  barraT.hidden = true;
  const notaT = el('p', 'nota seg-nota');
  notaT.hidden = true;
  const btnFiltros = boton('Filtrar recorridos', iconoFiltros(16), () => {
    barraT.hidden = !barraT.hidden;
    btnFiltros.classList.toggle('activo', !barraT.hidden || filtrosActivos());
  });
  const btnDescargarT = boton('Descargar la geometría de los recorridos', iconoDescargar(16), () => abrirDescarga());
  const btnRecargarT = boton('Actualizar recorridos', iconoSync(16), () => void cargarTracks());
  const encuadrarTracks = (): void => {
    const b = L.latLngBounds([]);
    grupoTracks.eachLayer((l) => l instanceof L.Polyline && b.extend(l.getBounds()));
    if (b.isValid()) mapa.fitBounds(b, { padding: [40, 40] });
  };
  const swT = interruptor('Recorridos', (v) => {
    tracksOn = v;
    if (v) void cargarTracks();
    else {
      ronda++;
      mapa.removeLayer(grupoTracks);
      grupoTracks.clearLayers();
    }
    notaT.hidden = !v;
    derT.classList.toggle('seg-activa', v);
  });
  derT.append(btnFiltros, btnRecargarT, ...(puede('exportar_recorridos') ? [btnDescargarT] : []), swT);
  filaT.append(izqT, derT);
  contT.append(filaT, barraT, notaT);

  const filtrosActivos = (): boolean => filtros.tecnicos.size > 0 || filtros.hasta !== '' || filtros.desde !== localISO(new Date(Date.now() - 7 * 86_400_000));

  const cumple = (t: TrackNube): boolean => {
    if (filtros.tecnicos.size && !filtros.tecnicos.has(t.tecnico_email)) return false;
    const ms = t.inicio ? Date.parse(t.inicio) : NaN;
    if (!Number.isFinite(ms)) return false;
    if (filtros.desde && ms < new Date(`${filtros.desde}T00:00:00`).getTime()) return false;
    if (filtros.hasta && ms > new Date(`${filtros.hasta}T23:59:59.999`).getTime()) return false;
    return true;
  };

  let actualizarBotones: (() => void) | null = null;
  function construirBarra(): void {
    const tecnicos = [...new Map(tracks.map((t) => [t.tecnico_email, t.tecnico_nombre] as const))].map(([valor, etiqueta]) => ({ valor, etiqueta })).sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
    const defs: DefFiltro[] = [defFecha(filtros), defTecnicos(filtros.tecnicos, tecnicos)];
    barraT.replaceChildren();
    actualizarBotones = montarDesplegables(barraT, defs, () => {
      btnFiltros.classList.toggle('activo', filtrosActivos());
      void dibujarTracks();
    });
  }

  async function cargarTracks(): Promise<void> {
    btnRecargarT.disabled = true;
    notaT.textContent = 'Cargando recorridos…';
    try {
      const r = await listarTracksNube();
      tracks = r.tracks;
      truncadoNube = r.truncado;
      construirBarra();
      await dibujarTracks();
    } catch (e) {
      notaT.textContent = '';
      aviso(e);
    } finally {
      btnRecargarT.disabled = false;
    }
  }

  async function dibujarTracks(): Promise<void> {
    if (!tracksOn) return;
    const mia = ++ronda;
    const visibles = tracks.filter(cumple);
    const aDibujar = visibles.slice(0, MAX_TRACKS_DIBUJADOS);
    grupoTracks.clearLayers();
    if (!mapa.hasLayer(grupoTracks)) grupoTracks.addTo(mapa);
    const tecn = new Set(visibles.map((t) => t.tecnico_email)).size;
    const resumen = (extra = ''): string =>
      visibles.length === 0
        ? 'Ningún recorrido con estos filtros.'
        : `${visibles.length} recorrido${visibles.length === 1 ? '' : 's'} · ${tecn} técnico${tecn === 1 ? '' : 's'}${extra}`;
    notaT.textContent = resumen(' · cargando…');

    let siguiente = 0;
    let fallos = 0;
    const trabajador = async (): Promise<void> => {
      while (mia === ronda) {
        const t = aDibujar[siguiente++];
        if (!t) return;
        try {
          let tramos = cacheGpx.get(t.id);
          if (!tramos) {
            tramos = porTramos(leerGpx(await gpxDeTrackNube(t.id))).map((tr) => tr.map((p): [number, number] => [p.lat, p.lon]));
            cacheGpx.set(t.id, tramos);
          }
          if (mia !== ronda) return;
          const color = colorTecnico(t.tecnico_email);
          const tip = tooltip([t.tecnico_nombre, fechaHora(t.inicio), km(t.distancia_m)].filter(Boolean));
          for (const tr of tramos) {
            if (tr.length < 2) continue;
            const linea = L.polyline(tr, { color, weight: 4, opacity: 0.9 }).bindTooltip(tip.cloneNode(true) as HTMLElement, { sticky: true }).addTo(grupoTracks);
            if (puedeEliminar) linea.on('click', (ev) => abrirPopupTrack(t, ev.latlng));
          }
        } catch {
          fallos++;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(SIMULTANEOS, aDibujar.length) }, trabajador));
    if (mia !== ronda) return;
    const partes: string[] = [];
    if (visibles.length > MAX_TRACKS_DIBUJADOS) partes.push(`se dibujan los ${MAX_TRACKS_DIBUJADOS} más recientes: afina el filtro`);
    if (truncadoNube) partes.push('hay más recorridos antiguos que no se listan');
    if (fallos) partes.push(`${fallos} no se pudo${fallos === 1 ? '' : 'ron'} cargar`);
    notaT.textContent = resumen(partes.length ? ` · ${partes.join(' · ')}` : '');
    actualizarBotones?.();
  }

  // ───────────────────────── Eliminar un recorrido desde el mapa (solo web del gestor) ─────────────────────────
  const puedeEliminar = puede('eliminar_recorridos');

  /** Al pulsar un recorrido: sus datos y «Eliminar recorrido», con confirmación en el mismo popup. */
  function abrirPopupTrack(t: TrackNube, pos: L.LatLng): void {
    // Dos vistas ya construidas que se alternan con `hidden`: si se reconstruyera el contenido, el botón pulsado se
    // sacaría del DOM durante su propio clic y Leaflet cerraría el popup sin llegar a eliminar nada.
    const cont = el('div', 'popup-track');
    const vistaResumen = el('div');
    const vistaConfirmar = el('div');
    vistaConfirmar.hidden = true;
    const ver = (confirmando: boolean): void => {
      vistaResumen.hidden = confirmando;
      vistaConfirmar.hidden = !confirmando;
    };
    vistaResumen.append(el('strong', undefined, t.tecnico_nombre), el('div', 'nota', [fechaHora(t.inicio), km(t.distancia_m)].filter(Boolean).join(' · ')));
    const pedir = el('button', 'btn btn-suave btn-mini peligro-texto', 'Eliminar recorrido');
    pedir.type = 'button';
    pedir.addEventListener('click', () => ver(true));
    vistaResumen.append(pedir);
    vistaConfirmar.append(el('p', 'nota', `¿Eliminar este recorrido de ${t.tecnico_nombre} (${fechaHora(t.inicio)})? Desaparecerá del mapa y de las descargas.`));
    const fila = el('div', 'tk-botones');
    const no = el('button', 'btn btn-suave btn-mini', 'Cancelar');
    no.type = 'button';
    no.addEventListener('click', () => ver(false));
    const si = el('button', 'btn btn-coral btn-mini', 'Eliminar');
    si.type = 'button';
    si.addEventListener('click', async () => {
      si.disabled = no.disabled = true;
      try {
        await eliminarTrackNube(t.id);
        mapa.closePopup();
        tracks = tracks.filter((x) => x.id !== t.id);
        cacheGpx.delete(t.id);
        construirBarra();
        await dibujarTracks();
        mostrarAviso('Recorrido eliminado.');
      } catch (e) {
        aviso(e);
        si.disabled = no.disabled = false;
      }
    });
    fila.append(no, si);
    vistaConfirmar.append(fila);
    cont.append(vistaResumen, vistaConfirmar);
    L.popup({ closeButton: true, minWidth: 200 }).setLatLng(pos).setContent(cont).openOn(mapa);
  }

  // ───────────────────────── Descarga de la geometría ─────────────────────────
  const MAX_DESCARGA = 1000;

  /** Tramos de un track (los baja si aún no están en memoria). */
  async function tramosDe(t: TrackNube): Promise<Array<Array<[number, number]>>> {
    let tramos = cacheGpx.get(t.id);
    if (!tramos) {
      tramos = porTramos(leerGpx(await gpxDeTrackNube(t.id))).map((tr) => tr.map((p): [number, number] => [p.lat, p.lon]));
      cacheGpx.set(t.id, tramos);
    }
    return tramos;
  }

  async function geometrias(lista: TrackNube[], progreso: (hechos: number) => void): Promise<FeatureCollection> {
    const features: FeatureCollection['features'] = [];
    let siguiente = 0;
    let hechos = 0;
    const trabajador = async (): Promise<void> => {
      for (;;) {
        const i = siguiente++;
        const t = lista[i];
        if (!t) return;
        const lineas = (await tramosDe(t)).filter((tr) => tr.length >= 2).map((tr) => tr.map(([la, lo]) => [lo, la]));
        if (lineas.length) {
          features[i] = {
            type: 'Feature',
            properties: { tecnico: t.tecnico_nombre, inicio: t.inicio ?? '', fin: t.fin ?? '', dist_km: t.distancia_m === null ? null : Math.round(t.distancia_m / 10) / 100, id: t.id },
            geometry: lineas.length === 1 ? { type: 'LineString', coordinates: lineas[0]! } : { type: 'MultiLineString', coordinates: lineas },
          };
        }
        progreso(++hechos);
      }
    };
    await Promise.all(Array.from({ length: Math.min(SIMULTANEOS, lista.length) }, trabajador));
    return { type: 'FeatureCollection', features: features.filter(Boolean) };
  }

  function abrirDescarga(): void {
    if (tracks.length === 0) return aviso(new Error('Todavía no hay recorridos cargados. Activa la capa y vuelve a probar.'));
    const filtrados = tracks.filter(cumple);
    const cont = el('div');
    cont.style.cssText = 'display:flex;flex-direction:column;gap:16px';
    const alcance = el('div');
    alcance.style.cssText = 'display:flex;flex-direction:column;gap:8px';
    const opciones: Array<[string, string, TrackNube[]]> = [
      ['filtrados', `Los recorridos filtrados (${filtrados.length})`, filtrados],
      ['todos', `Todos los recorridos (${tracks.length})`, tracks],
    ];
    let elegido = filtrados.length > 0 || tracks.length === 0 ? 'filtrados' : 'todos';
    for (const [valor, texto] of opciones) {
      const l = el('label', 'filtro-check');
      const r = el('input');
      r.type = 'radio';
      r.name = 'alcance-recorridos';
      r.checked = valor === elegido;
      r.addEventListener('change', () => (elegido = valor));
      l.append(r, el('span', undefined, texto));
      alcance.append(l);
    }
    const estado = el('p', 'nota');
    const rejilla = el('div', 'rejilla-3');
    const botones: HTMLButtonElement[] = [];
    const formatos: Array<['kml' | 'shp' | 'geojson', string, string]> = [
      ['kml', 'KML', iconoArchivoKml(22)],
      ['shp', 'SHP', iconoArchivoZip(22)],
      ['geojson', 'GeoJSON', iconoDescargar(22)],
    ];
    for (const [formato, texto, icono] of formatos) {
      const b = el('button', 'btn btn-suave');
      b.type = 'button';
      b.style.cssText = 'flex-direction:column;gap:4px;min-height:60px';
      b.innerHTML = `<span class="icono-acento" style="display:inline-flex">${icono}</span>`;
      b.append(el('span', undefined, texto));
      b.addEventListener('click', async () => {
        const lista = (opciones.find((o) => o[0] === elegido) ?? opciones[0]!)[2];
        if (lista.length === 0) return void (estado.textContent = 'No hay recorridos que descargar con esta elección.');
        const usar = lista.slice(0, MAX_DESCARGA);
        botones.forEach((x) => (x.disabled = true));
        try {
          const fc = await geometrias(usar, (n) => (estado.textContent = `Preparando… ${n} de ${usar.length}`));
          if (fc.features.length === 0) throw new Error('Los recorridos elegidos no tienen geometría que descargar.');
          const base = `Recorridos_${localISO(new Date())}`;
          if (formato === 'geojson') await entregarArchivo(`${base}.geojson`, strToU8(JSON.stringify(fc)), 'application/geo+json', base);
          else {
            const a = exportarCapa(formato, base, fc);
            await entregarArchivo(a.nombre, a.bytes, a.mime, base);
          }
          estado.textContent = lista.length > usar.length ? `Descargados los ${usar.length} más recientes (el máximo por archivo).` : `Descargados ${fc.features.length} recorridos.`;
        } catch (e) {
          estado.textContent = e instanceof Error ? e.message : String(e);
        } finally {
          botones.forEach((x) => (x.disabled = false));
        }
      });
      botones.push(b);
      rejilla.append(b);
    }
    cont.append(alcance, rejilla, estado);
    abrirModal({ etiqueta: 'Descargar', titulo: 'Geometría de los recorridos', contenido: cont });
  }

  // ───────────────────────── Posiciones ─────────────────────────
  const grupoPos = L.layerGroup();
  let posOn = false;
  let temporizador: number | null = null;
  let posiciones: PosicionNube[] = [];

  const filaP = el('div', 'fila');
  const izqP = el('div', 'fila-izq');
  const puntoP = el('span', 'punto');
  const verde = colorToken('--ok', '#10b981');
  puntoP.style.background = verde;
  puntoP.style.boxShadow = `0 0 0 2px ${verde}`;
  izqP.append(puntoP, nombreIr('Posición de técnicos', 'Ir a las posiciones', () => encuadrarPosiciones()));
  const derP = el('div', 'fila-der');
  const notaP = el('p', 'nota seg-nota');
  notaP.hidden = true;
  const btnRecargarP = boton('Actualizar posiciones ahora', iconoSync(16), () => void cargarPosiciones());
  const encuadrarPosiciones = (): void => {
    const pts = posiciones.map((p): [number, number] => [p.lat, p.lon]);
    if (pts.length) mapa.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 16 });
  };
  const swP = interruptor('Posición de técnicos', (v) => {
    posOn = v;
    notaP.hidden = !v;
    listaP.hidden = !v;
    if (v) {
      void cargarPosiciones();
      temporizador = window.setInterval(() => void cargarPosiciones(), CADA_MS);
    } else {
      if (temporizador !== null) window.clearInterval(temporizador);
      temporizador = null;
      mapa.removeLayer(grupoPos);
      grupoPos.clearLayers();
      listaP.replaceChildren();
    }
  });
  derP.append(btnRecargarP, swP);
  filaP.append(izqP, derP);
  const listaP = el('div', 'seg-lista');
  listaP.hidden = true;
  contP.append(filaP, notaP, listaP);

  let ultimaCarga = 0;
  async function cargarPosiciones(): Promise<void> {
    btnRecargarP.disabled = true;
    try {
      posiciones = await listarPosicionesNube();
      ultimaCarga = Date.now();
      pintarPosiciones();
    } catch (e) {
      aviso(e);
    } finally {
      btnRecargarP.disabled = false;
    }
  }

  function pintarPosiciones(): void {
    if (!posOn) return;
    const ahora = Date.now();
    grupoPos.clearLayers();
    if (!mapa.hasLayer(grupoPos)) grupoPos.addTo(mapa);
    let activos = 0;
    listaP.replaceChildren();
    for (const p of [...posiciones].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))) {
      const edad = ahora - p.t;
      const apagada = !p.grabando || edad > VIEJA_MS;
      if (!apagada) activos++;
      const m = L.marker([p.lat, p.lon], { icon: iconoTecnico(apagada ? GRIS_SIN_CONEXION : colorToken('--ok', '#10b981')), opacity: apagada ? 0.85 : 1, keyboard: false });
      m.bindTooltip(tooltip([p.nombre, apagada ? 'Sin conexión' : 'En línea', p.grabando ? `${hace(edad)} (${hora(new Date(p.t))})` : `Recorrido terminado ${hace(edad)}`]), { direction: 'top', offset: [0, -16] });
      m.addTo(grupoPos);
      // Lista bajo la capa: al elegir un técnico el mapa va a su posición
      const fila = el('button', 'seg-tec');
      fila.type = 'button';
      fila.title = `Ir a la posición de ${p.nombre}`;
      const punto = el('span', 'punto');
      const col = apagada ? GRIS_SIN_CONEXION : colorToken('--ok', '#10b981');
      punto.style.background = col;
      punto.style.boxShadow = `0 0 0 2px ${col}`;
      fila.append(punto, el('span', 'seg-tec-nombre', p.nombre), el('span', 'seg-tec-edad', apagada && !p.grabando ? 'sin conexión' : hace(edad)));
      fila.addEventListener('click', () => {
        mapa.setView([p.lat, p.lon], Math.max(mapa.getZoom(), 16));
        m.openTooltip();
      });
      listaP.append(fila);
    }
    notaP.textContent = posiciones.length
      ? `${activos} en línea (verde) · ${posiciones.length - activos} sin conexión (gris) · actualizado a las ${hora(new Date(ultimaCarga))}`
      : `Ningún técnico ha enviado su posición · actualizado a las ${hora(new Date(ultimaCarga))}`;
  }

  // Al volver a la pestaña tras un rato, se pone al día lo que esté visible
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (posOn && Date.now() - ultimaCarga > 60_000) void cargarPosiciones();
  });
  // El «hace X min» se reescribe aunque no haya datos nuevos
  window.setInterval(() => posOn && pintarPosiciones(), 60_000);

  const apagar = (sw: HTMLInputElement): void => {
    if (!sw.checked) return;
    sw.checked = false;
    sw.dispatchEvent(new Event('change'));
  };
  const capas: CapaExtra[] = [];
  if (puede('ver_recorridos_guardados')) capas.push({ id: 'seguimiento.recorridos', nombre: 'Recorridos de técnicos', color: PALETA[0]!, fila: contT, apagar: () => apagar(swT.input) });
  if (puede('ver_posiciones_otros')) capas.push({ id: 'seguimiento.posiciones', nombre: 'Posición de técnicos', color: verde, fila: contP, apagar: () => apagar(swP.input) });
  return capas;
}
