import L from 'leaflet';
import { listarPosicionesNube, listarTracksNube, gpxDeTrackNube, type PosicionNube, type TrackNube } from '@/data/api/seguimientoApi';
import { puede } from '@/domain/permisos';
import { leerGpx } from '@/domain/tracks/gpx';
import { porTramos } from '@/domain/tracks/geo';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoFiltros, iconoSync } from '@/ui/shared/iconos';
import { iconoPin, type MapaApp } from '@/ui/shared/mapa';
import { defFecha, defTecnicos, localISO, montarDesplegables, type DefFiltro } from './filtrosRegistros';

/**
 * Capas de seguimiento del mapa del gestor: «Recorridos» (los tracks cerrados que los técnicos suben solos, con filtro por días y
 * técnicos) y «Posición de técnicos» (la última posición que envía el móvil cada 5 min mientras graba un recorrido).
 * Las posiciones se refrescan solas cada 5 min mientras la capa está visible, y también con el botón de actualizar.
 */
const CADA_MS = 5 * 60_000;
const MAX_TRACKS_DIBUJADOS = 100;
const SIMULTANEOS = 4;
/** A partir de aquí la posición se considera «vieja» (se pinta apagada) */
const VIEJA_MS = 15 * 60_000;
const PALETA = ['#e4572e', '#17bebb', '#ffc914', '#76b041', '#7b5cd6', '#f28cb1', '#2e86ab', '#c1666b'];

/** Color estable por técnico: el mismo en recorridos y posiciones, y el mismo siempre. */
export function colorTecnico(email: string): string {
  let h = 0;
  for (const c of email.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETA[h % PALETA.length]!;
}
const nombreCorto = (email: string): string => email.split('@')[0] ?? email;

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
function interruptor(aria: string, alCambiar: (v: boolean) => void): HTMLLabelElement {
  const caja = el('label', 'interruptor');
  const input = el('input');
  input.type = 'checkbox';
  input.setAttribute('aria-label', aria);
  input.addEventListener('change', () => alCambiar(input.checked));
  caja.append(input, el('span', 'interruptor-pista'));
  return caja;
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
function tooltip(lineas: string[]): HTMLElement {
  const d = el('div');
  lineas.forEach((t, i) => d.append(...(i ? [document.createElement('br')] : []), document.createTextNode(t)));
  return d;
}

export function montarCapasSeguimiento(opts: { app: MapaApp; cuerpo: HTMLElement }): void {
  if (!puede('ver_pestana_mapa')) return;
  const mapa = opts.app.map;

  const sec = el('div', 'seccion');
  const cab = el('div', 'seccion-cab');
  cab.append(el('span', 'etiqueta-sec', 'Seguimiento de técnicos'));
  const lista = el('div', 'lista-div');
  sec.append(cab, lista);
  opts.cuerpo.append(sec);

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
  const puntoT = el('span', 'punto punto-cuadrado');
  puntoT.style.background = PALETA[0]!;
  izqT.append(puntoT, nombreIr('Recorridos', 'Ir a los recorridos', () => encuadrarTracks()));
  const derT = el('div', 'fila-der');
  const barraT = el('div', 'filtros-barra seg-barra');
  barraT.hidden = true;
  const notaT = el('p', 'nota seg-nota');
  notaT.hidden = true;
  const btnFiltros = boton('Filtrar recorridos', iconoFiltros(16), () => {
    barraT.hidden = !barraT.hidden;
    btnFiltros.classList.toggle('activo', !barraT.hidden || filtrosActivos());
  });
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
  derT.append(btnFiltros, btnRecargarT, swT);
  filaT.append(izqT, derT);
  lista.append(filaT, barraT, notaT);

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
    const tecnicos = [...new Set(tracks.map((t) => t.tecnico_email))].sort();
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
          const tip = tooltip([nombreCorto(t.tecnico_email), fechaHora(t.inicio), km(t.distancia_m)].filter(Boolean));
          for (const tr of tramos) {
            if (tr.length < 2) continue;
            L.polyline(tr, { color, weight: 4, opacity: 0.9 }).bindTooltip(tip.cloneNode(true) as HTMLElement, { sticky: true }).addTo(grupoTracks);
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

  // ───────────────────────── Posiciones ─────────────────────────
  const grupoPos = L.layerGroup();
  let posOn = false;
  let temporizador: number | null = null;
  let posiciones: PosicionNube[] = [];

  const filaP = el('div', 'fila');
  const izqP = el('div', 'fila-izq');
  const puntoP = el('span', 'punto');
  puntoP.style.background = PALETA[1]!;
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
    if (v) {
      void cargarPosiciones();
      temporizador = window.setInterval(() => void cargarPosiciones(), CADA_MS);
    } else {
      if (temporizador !== null) window.clearInterval(temporizador);
      temporizador = null;
      mapa.removeLayer(grupoPos);
      grupoPos.clearLayers();
    }
  });
  derP.append(btnRecargarP, swP);
  filaP.append(izqP, derP);
  lista.append(filaP, notaP);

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
    for (const p of posiciones) {
      const edad = ahora - p.t;
      const apagada = !p.grabando || edad > VIEJA_MS;
      if (!apagada) activos++;
      const m = L.marker([p.lat, p.lon], { icon: iconoPin(apagada ? '#8a8f98' : colorTecnico(p.email)), opacity: apagada ? 0.7 : 1, keyboard: false });
      m.bindTooltip(tooltip([nombreCorto(p.email), p.grabando ? `${hace(edad)} (${hora(new Date(p.t))})` : `Recorrido terminado ${hace(edad)}`]), { direction: 'top', offset: [0, -28] });
      m.addTo(grupoPos);
    }
    notaP.textContent = posiciones.length
      ? `${activos} en recorrido · ${posiciones.length - activos} sin actualizar · actualizado a las ${hora(new Date(ultimaCarga))}`
      : `Ningún técnico ha enviado su posición · actualizado a las ${hora(new Date(ultimaCarga))}`;
  }

  // Al volver a la pestaña tras un rato, se pone al día lo que esté visible
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (posOn && Date.now() - ultimaCarga > 60_000) void cargarPosiciones();
  });
  // El «hace X min» se reescribe aunque no haya datos nuevos
  window.setInterval(() => posOn && pintarPosiciones(), 60_000);
}
