import type { Feature, FeatureCollection } from 'geojson';
import L from 'leaflet';
import type { GestorProyecto } from '@/domain/capas';
import { areaM2, longitudLineaM, minimoVertices, textoMedicion, type ModoMedicion } from '@/domain/medicion';
import { puede } from '@/domain/permisos';
import { mostrarAviso } from './aviso';
import { iconoCerrar, iconoCheck, iconoDeshacer, iconoPoligono, iconoSegmento } from './iconos';
import type { MapaApp } from './mapa';

/** Mientras se mide: vértices y trazo en el color de acento oscuro (lima); al guardar, la capa queda en azul cielo. */
const COLOR_TRAZO = '#d9f99d';
const COLOR_BORDE_VERTICE = '#090a0c';
const COLOR_CAPA_GUARDADA = '#38bdf8';
const OPACIDAD_CAPA_GUARDADA = 0.35;

/** Lo que hay que guardar de una medición terminada. */
export interface MedicionParaGuardar {
  modo: ModoMedicion;
  /** El resultado en texto (p. ej. «1,25 ha»). */
  valor: string;
  /** La medición como elemento GeoJSON (polígono o línea), con su superficie o longitud. */
  elemento: Feature;
}

export interface HerramientaMedir {
  /** Abre la barra de medición (por defecto, en modo área) y empieza a recoger puntos del mapa. */
  iniciar(modo?: ModoMedicion): void;
  detener(): void;
  /** Si hay una medición en curso. */
  readonly activa: boolean;
}

/**
 * Herramienta «Medir»: barra superior con Área | Línea, deshacer, guardar y cerrar; y una píldora inferior con el
 * resultado en directo. Cada toque en el mapa añade un vértice. «Guardar» crea una capa del proyecto con la medición,
 * salvo que se indique `alGuardar` (escritorio: pregunta si va a una capa nueva o a una existente). En el escritorio el resultado va en el centro de la misma fila.
 */
export function montarMedicion(opts: {
  app: MapaApp;
  proyecto: () => GestorProyecto | null;
  /** true = el resultado va dentro de la barra, en el centro de su única fila (escritorio). Por defecto es una píldora aparte, abajo (móvil). */
  valorEnBarra?: boolean;
  /**
   * Sustituye al guardado por defecto (una capa nueva «Medición (…)»). Devuelve true si se guardó, y entonces la
   * medición termina; con false (cancelado) la medición sigue abierta con sus puntos.
   */
  alGuardar?: (medicion: MedicionParaGuardar, proyecto: GestorProyecto) => Promise<boolean>;
  /** Se llama al empezar y al terminar la medición, sea cual sea la causa (cerrar, guardar, Escape, cambiar de pestaña…). */
  alCambiar?: (activa: boolean) => void;
}): HerramientaMedir {
  const { app } = opts;
  const mapa = app.map;

  // ── interfaz ──
  const barra = document.createElement('div');
  barra.className = 'medir-barra';
  barra.hidden = true;
  barra.innerHTML = `
    <div class="medir-caja vidrio" role="toolbar" aria-label="Medir">
      <div class="segmentado" role="group" aria-label="Tipo de medición">
        <button type="button" class="seg-opcion medir-modo" data-modo="area" aria-pressed="true">${iconoPoligono(14)}Área</button>
        <button type="button" class="seg-opcion medir-modo" data-modo="linea" aria-pressed="false">${iconoSegmento(14)}Línea</button>
      </div>
      <div class="medir-acciones">
        <button type="button" class="medir-btn" data-accion="deshacer" aria-label="Deshacer punto" title="Deshacer punto">${iconoDeshacer(18)}</button>
        <button type="button" class="medir-guardar" data-accion="guardar" title="Guardar medición">${iconoCheck(14)}<span>Guardar</span></button>
        <button type="button" class="medir-btn medir-cerrar" data-accion="cerrar" aria-label="Cerrar medición" title="Cerrar medición">${iconoCerrar(18)}</button>
      </div>
    </div>`;
  const pildora = document.createElement('div');
  pildora.className = 'medir-pildora';
  pildora.hidden = true;
  pildora.innerHTML = `
    <div class="medir-pildora-caja vidrio" role="status">
      <span class="medir-etiqueta"></span>
      <span class="medir-valor dato-mono"></span>
      <span class="medir-ayuda">Toca el mapa</span>
    </div>`;
  document.body.append(barra);
  if (opts.valorEnBarra) {
    // Escritorio: el resultado va en el centro de la barra, entre el modo (Área | Línea) y las acciones, sin el texto «Toca el mapa»
    pildora.classList.add('medir-pildora-integrada');
    pildora.querySelector('.medir-pildora-caja')!.classList.remove('vidrio');
    pildora.querySelector('.medir-ayuda')!.remove();
    const caja = barra.querySelector('.medir-caja')!;
    caja.insertBefore(pildora, caja.querySelector('.medir-acciones'));
  } else {
    document.body.append(pildora);
  }

  const botonesModo = [...barra.querySelectorAll<HTMLButtonElement>('.medir-modo')];
  const botonGuardar = barra.querySelector<HTMLButtonElement>('[data-accion="guardar"]')!;
  const etiqueta = pildora.querySelector<HTMLElement>('.medir-etiqueta')!;
  const valor = pildora.querySelector<HTMLElement>('.medir-valor')!;

  // ── estado ──
  if (!mapa.getPane('medicion')) mapa.createPane('medicion').style.zIndex = '455';
  const dibujo = L.layerGroup().addTo(mapa);
  let activa = false;
  let modo: ModoMedicion = 'area';
  let puntos: L.LatLng[] = [];

  const vertices = () => puntos.map((p) => ({ lat: p.lat, lon: p.lng }));

  const repintar = (): void => {
    dibujo.clearLayers();
    for (const p of puntos) {
      L.circleMarker(p, {
        pane: 'medicion',
        interactive: false, // el toque sigue hasta el mapa y añade otro punto
        radius: 5,
        color: COLOR_BORDE_VERTICE,
        weight: 2,
        fillColor: COLOR_TRAZO,
        fillOpacity: 1,
      }).addTo(dibujo);
    }
    if (puntos.length >= 2) {
      if (modo === 'area' && puntos.length >= 3) {
        L.polygon(puntos, { pane: 'medicion', interactive: false, color: COLOR_TRAZO, weight: 2, fillColor: COLOR_TRAZO, fillOpacity: 0.18 }).addTo(dibujo);
      } else {
        L.polyline(puntos, { pane: 'medicion', interactive: false, color: COLOR_TRAZO, weight: 2.5, dashArray: '5, 5' }).addTo(dibujo);
      }
    }
    etiqueta.textContent = modo === 'area' ? 'Superficie:' : 'Distancia:';
    valor.textContent = textoMedicion(modo, vertices());
  };

  const ponerModo = (m: ModoMedicion): void => {
    modo = m;
    for (const b of botonesModo) b.setAttribute('aria-pressed', String(b.dataset.modo === m));
    repintar();
  };

  const alTocarMapa = (ev: L.LeafletMouseEvent): void => {
    puntos.push(ev.latlng);
    repintar();
  };

  const alTeclado = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Escape') return;
    if (document.querySelector('.modal-fondo')) return; // Escape cierra primero la ventana abierta (p. ej. el destino al guardar), sin perder los puntos
    detener();
  };

  function detener(): void {
    if (!activa) return;
    activa = false;
    puntos = [];
    dibujo.clearLayers();
    barra.hidden = true;
    pildora.hidden = true;
    document.body.classList.remove('midiendo');
    mapa.getContainer().classList.remove('midiendo-mapa');
    mapa.off('click', alTocarMapa);
    document.removeEventListener('keydown', alTeclado);
    app.suspenderConsulta(false);
    opts.alCambiar?.(false);
  }

  function iniciar(m: ModoMedicion = 'area'): void {
    if (!puede('usar_herramienta_medir')) return;
    if (!activa) {
      activa = true;
      puntos = [];
      mapa.closePopup();
      barra.hidden = false;
      pildora.hidden = false;
      document.body.classList.add('midiendo');
      mapa.getContainer().classList.add('midiendo-mapa');
      mapa.on('click', alTocarMapa);
      document.addEventListener('keydown', alTeclado);
      app.suspenderConsulta(true); // tocar una geometría no debe abrir su ventana de atributos
      opts.alCambiar?.(true);
    } else {
      puntos = [];
    }
    ponerModo(m);
  }

  const deshacer = (): void => {
    if (puntos.length === 0) return;
    puntos.pop();
    repintar();
  };

  /** La medición como elemento GeoJSON (en [lon, lat]); el polígono lleva el anillo cerrado. */
  const comoFeature = (): Feature => {
    const v = vertices();
    const coords = v.map((p) => [p.lon, p.lat]);
    if (modo === 'area') {
      return {
        type: 'Feature',
        properties: { tipo: 'area', superficie_m2: Math.round(areaM2(v)), medido_en: new Date().toISOString() },
        geometry: { type: 'Polygon', coordinates: [[...coords, coords[0]!]] },
      };
    }
    return {
      type: 'Feature',
      properties: { tipo: 'linea', longitud_m: Math.round(longitudLineaM(v) * 10) / 10, medido_en: new Date().toISOString() },
      geometry: { type: 'LineString', coordinates: coords },
    };
  };

  const guardar = async (): Promise<void> => {
    const minimo = minimoVertices(modo);
    if (puntos.length < minimo) {
      mostrarAviso(`Añade al menos ${minimo} puntos`);
      return;
    }
    const proyecto = opts.proyecto();
    if (!proyecto) {
      mostrarAviso('Las capas se están cargando; inténtalo de nuevo en un momento.', 'error');
      return;
    }
    botonGuardar.disabled = true;
    if (opts.alGuardar) {
      try {
        if (await opts.alGuardar({ modo, valor: textoMedicion(modo, vertices()), elemento: comoFeature() }, proyecto)) detener();
      } catch (e) {
        console.warn('No se pudo guardar la medición', e);
        mostrarAviso('No se pudo guardar la medición.', 'error');
      } finally {
        botonGuardar.disabled = false;
      }
      return;
    }
    try {
      const datos: FeatureCollection = { type: 'FeatureCollection', features: [comoFeature()] };
      const capa = await proyecto.anadir(`Medición (${textoMedicion(modo, vertices())})`, datos);
      proyecto.editar(capa.id, { color: COLOR_CAPA_GUARDADA, opacidad: OPACIDAD_CAPA_GUARDADA });
      detener();
      mostrarAviso('Medición guardada en Capas del proyecto');
    } catch (e) {
      mostrarAviso(`No se pudo guardar la medición: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      botonGuardar.disabled = false;
    }
  };

  for (const b of botonesModo) b.addEventListener('click', () => ponerModo(b.dataset.modo as ModoMedicion));
  barra.querySelector('[data-accion="deshacer"]')!.addEventListener('click', deshacer);
  botonGuardar.addEventListener('click', () => void guardar());
  barra.querySelector('[data-accion="cerrar"]')!.addEventListener('click', detener);

  return {
    iniciar,
    detener,
    get activa() {
      return activa;
    },
  };
}
