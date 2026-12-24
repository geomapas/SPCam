import L from 'leaflet';
import { puntosDentro } from '@/domain/controles/geometria';
import type { PuntoUnible } from '@/domain/controles/tipos';
import { poligonoATexto, problemaDePoligono } from '@/domain/formularios/geometria';
import type { Vertice } from '@/domain/medicion';
import { puede } from '@/domain/permisos';
import { mostrarAviso } from './aviso';
import { iconoCerrar, iconoCheck, iconoDeshacer } from './iconos';
import type { MapaApp } from './mapa';

const COLOR_TRAZO = '#d9f99d'; // lima, como Medir
const COLOR_BORDE_VERTICE = '#090a0c';

/** Lo que hay que guardar de un contorno terminado. */
export interface ContornoParaUnir {
  vertices: Vertice[];
  /** Texto GeoJSON `Polygon`. */
  geometria: string;
  /** Puntos libres que caen dentro (los que se pueden unir). */
  dentro: PuntoUnible[];
  /** Dentro del contorno pero ya en otro control. */
  enOtroControl: number;
  /** Dentro del contorno pero sin completar (un borrador no llega a la nube). */
  borradores: number;
}

export interface HerramientaControl {
  /** Abre la barra y empieza a recoger los vértices del contorno. */
  iniciar(): void;
  detener(): void;
  readonly activa: boolean;
}

/**
 * Herramienta «Control» (unir puntos en un polígono de control). Igual que Medir: barra arriba con deshacer, guardar y cerrar; píldora con
 * lo que hay dentro; cada toque en el mapa añade un vértice. Los puntos libres que caen dentro se resaltan en directo. «Guardar» entrega el
 * contorno a `alGuardar` (que pide el nombre, deja quitar puntos y crea el control); con true la herramienta termina.
 * El polígono es un conjunto de puntos unidos: su área no se mide ni se guarda como dato.
 */
export function montarControl(opts: {
  app: MapaApp;
  /** Los puntos que se pueden unir ahora mismo (se vuelven a pedir cada vez que se inicia la herramienta). */
  puntos: () => Promise<PuntoUnible[]>;
  alGuardar: (contorno: ContornoParaUnir) => Promise<boolean>;
  /** true = el resultado va dentro de la barra (escritorio). Por defecto es una píldora aparte, abajo (móvil). */
  valorEnBarra?: boolean;
  alCambiar?: (activa: boolean) => void;
}): HerramientaControl {
  const { app } = opts;
  const mapa = app.map;

  const barra = document.createElement('div');
  barra.className = 'medir-barra';
  barra.hidden = true;
  barra.innerHTML = `
    <div class="medir-caja vidrio" role="toolbar" aria-label="Crear un área uniendo puntos">
      <div class="medir-titulo"><span class="etiqueta-sec">Control</span><span class="medir-subtitulo">Dibuja el contorno</span></div>
      <div class="medir-acciones">
        <button type="button" class="medir-btn" data-accion="deshacer" aria-label="Deshacer punto" title="Deshacer punto">${iconoDeshacer(18)}</button>
        <button type="button" class="medir-guardar" data-accion="guardar" title="Unir los puntos de dentro">${iconoCheck(14)}<span>Unir</span></button>
        <button type="button" class="medir-btn medir-cerrar" data-accion="cerrar" aria-label="Cerrar" title="Cerrar">${iconoCerrar(18)}</button>
      </div>
    </div>`;
  const pildora = document.createElement('div');
  pildora.className = 'medir-pildora';
  pildora.hidden = true;
  pildora.innerHTML = `
    <div class="medir-pildora-caja vidrio" role="status">
      <span class="medir-etiqueta">Puntos dentro:</span>
      <span class="medir-valor dato-mono"></span>
      <span class="medir-ayuda">Toca el mapa</span>
    </div>`;
  document.body.append(barra);
  if (opts.valorEnBarra) {
    pildora.classList.add('medir-pildora-integrada');
    pildora.querySelector('.medir-pildora-caja')!.classList.remove('vidrio');
    pildora.querySelector('.medir-ayuda')!.remove();
    const caja = barra.querySelector('.medir-caja')!;
    caja.insertBefore(pildora, caja.querySelector('.medir-acciones'));
  } else {
    document.body.append(pildora);
  }
  const botonGuardar = barra.querySelector<HTMLButtonElement>('[data-accion="guardar"]')!;
  const valor = pildora.querySelector<HTMLElement>('.medir-valor')!;

  if (!mapa.getPane('medicion')) mapa.createPane('medicion').style.zIndex = '455';
  const dibujo = L.layerGroup().addTo(mapa);
  let activa = false;
  let vertices: L.LatLng[] = [];
  let puntos: PuntoUnible[] = [];

  const comoVertices = (): Vertice[] => vertices.map((p) => ({ lat: p.lat, lon: p.lng }));

  function dentroDelContorno(): { libres: PuntoUnible[]; enOtro: number; borradores: number } {
    const v = comoVertices();
    if (v.length < 3) return { libres: [], enOtro: 0, borradores: 0 };
    const libres = puntosDentro(v, puntos);
    const otros = puntos.filter((p) => p.estado !== 'LIBRE' && puntosDentro(v, [{ ...p, estado: 'LIBRE' }]).length > 0);
    return { libres, enOtro: otros.filter((p) => p.estado === 'EN_CONTROL').length, borradores: otros.filter((p) => p.estado === 'NO_ENVIABLE').length };
  }

  function repintar(): void {
    dibujo.clearLayers();
    for (const p of vertices) {
      L.circleMarker(p, { pane: 'medicion', interactive: false, radius: 5, color: COLOR_BORDE_VERTICE, weight: 2, fillColor: COLOR_TRAZO, fillOpacity: 1 }).addTo(dibujo);
    }
    if (vertices.length >= 3) {
      L.polygon(vertices, { pane: 'medicion', interactive: false, color: COLOR_TRAZO, weight: 2, fillColor: COLOR_TRAZO, fillOpacity: 0.18 }).addTo(dibujo);
    } else if (vertices.length === 2) {
      L.polyline(vertices, { pane: 'medicion', interactive: false, color: COLOR_TRAZO, weight: 2.5, dashArray: '5, 5' }).addTo(dibujo);
    }
    const { libres, enOtro, borradores } = dentroDelContorno();
    for (const p of libres) {
      L.circleMarker([p.lat, p.lon], { pane: 'medicion', interactive: false, radius: 14, color: COLOR_TRAZO, weight: 3, fill: false }).addTo(dibujo);
    }
    const extra = [enOtro ? `${enOtro} ya en otra área` : '', borradores ? `${borradores} sin completar` : ''].filter(Boolean).join(' · ');
    valor.textContent = `${libres.length}${extra ? ` (${extra})` : ''}`;
  }

  const alTocarMapa = (ev: L.LeafletMouseEvent): void => {
    vertices.push(ev.latlng);
    repintar();
  };
  const alTeclado = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Escape') return;
    if (document.querySelector('.modal-fondo')) return; // Escape cierra primero la ventana abierta, sin perder el contorno
    detener();
  };

  function detener(): void {
    if (!activa) return;
    activa = false;
    vertices = [];
    puntos = [];
    dibujo.clearLayers();
    barra.hidden = true;
    pildora.hidden = true;
    document.body.classList.remove('midiendo', 'uniendo-control');
    mapa.getContainer().classList.remove('midiendo-mapa');
    mapa.off('click', alTocarMapa);
    document.removeEventListener('keydown', alTeclado);
    app.suspenderConsulta(false);
    opts.alCambiar?.(false);
  }

  async function iniciar(): Promise<void> {
    if (!puede('fusionar_controles') || activa) return;
    try {
      puntos = await opts.puntos();
    } catch {
      mostrarAviso('No se pudieron cargar los puntos.', 'error');
      return;
    }
    if (puntos.filter((p) => p.estado === 'LIBRE').length < 2) {
      const n = (e: PuntoUnible['estado']): number => puntos.filter((p) => p.estado === e).length;
      const libres = n('LIBRE');
      const motivos = [
        n('SIN_ORTOPTEROS') ? `${n('SIN_ORTOPTEROS')} sin ortópteros` : '',
        n('NO_ENVIABLE') ? `${n('NO_ENVIABLE')} sin completar` : '',
        n('EN_CONTROL') ? `${n('EN_CONTROL')} ya en otra área` : '',
      ].filter(Boolean);
      mostrarAviso(
        `Hacen falta al menos 2 fichas completas con ortópteros que se vean en el mapa. Ahora hay ${libres}${motivos.length ? ` (además: ${motivos.join(', ')})` : ''}.`,
      );
      return;
    }
    activa = true;
    vertices = [];
    mapa.closePopup();
    barra.hidden = false;
    pildora.hidden = false;
    document.body.classList.add('midiendo', 'uniendo-control');
    mapa.getContainer().classList.add('midiendo-mapa');
    mapa.on('click', alTocarMapa);
    document.addEventListener('keydown', alTeclado);
    app.suspenderConsulta(true); // tocar una geometría no debe abrir su ventana de atributos
    opts.alCambiar?.(true);
    repintar();
  }

  async function guardar(): Promise<void> {
    const v = comoVertices();
    const problema = problemaDePoligono(v);
    if (problema) {
      mostrarAviso(problema, 'error');
      return;
    }
    const { libres, enOtro, borradores } = dentroDelContorno();
    if (libres.length < 2) {
      mostrarAviso('Dentro del contorno hacen falta al menos 2 puntos libres.', 'error');
      return;
    }
    botonGuardar.disabled = true;
    try {
      if (await opts.alGuardar({ vertices: v, geometria: poligonoATexto(v), dentro: libres, enOtroControl: enOtro, borradores })) detener();
    } catch (e) {
      console.warn('No se pudo unir los puntos', e);
      mostrarAviso('No se pudo crear el área.', 'error');
    } finally {
      botonGuardar.disabled = false;
    }
  }

  barra.querySelector('[data-accion="deshacer"]')!.addEventListener('click', () => {
    vertices.pop();
    repintar();
  });
  botonGuardar.addEventListener('click', () => void guardar());
  barra.querySelector('[data-accion="cerrar"]')!.addEventListener('click', detener);

  return {
    iniciar: () => void iniciar(),
    detener,
    get activa() {
      return activa;
    },
  };
}
