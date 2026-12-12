import L from 'leaflet';
import { FORMULARIOS } from '@/config';
import { areaM2, textoArea, type Vertice } from '@/domain/medicion';
import { poligonoATexto, problemaDePoligono } from '@/domain/formularios';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoCerrar, iconoCheck, iconoDeshacer } from '@/ui/shared/iconos';

/** Qué se va a dibujar: el título que sale en la barra, el polígono actual (si se edita) y dónde está la ficha. */
export interface PeticionArea {
  titulo: string;
  inicial: Vertice[] | null;
  centro: { lat: number; lon: number } | null;
}

export interface DibujoArea {
  /**
   * Oculta la ficha (sin cerrarla) y deja dibujar un polígono tocando el mapa. Devuelve el polígono como texto GeoJSON
   * al guardar, o `undefined` si se cancela (X, Escape, o se abre otra superficie).
   */
  dibujar(p: PeticionArea): Promise<string | undefined>;
  /** Cancela el dibujo en curso, si lo hay (p. ej. porque se cerró la ficha). */
  cancelar(): void;
}

/** Mismos colores que la herramienta Medir: lima mientras se dibuja. */
const COLOR_TRAZO = '#d9f99d';
const COLOR_BORDE_VERTICE = '#090a0c';

/**
 * Dibujo del «área afectada» de una especie (pregunta GEOMETRIA). Reutiliza el aspecto de la barra de Medir
 * (`.medir-*`): barra arriba con título, deshacer, guardar y cerrar, y una píldora abajo con la superficie en directo.
 * Cada toque en el mapa añade un vértice. La ficha queda oculta (`body.dibujando-area`) y vuelve al terminar.
 */
export function montarDibujoArea(opts: { mapa: L.Map; suspenderConsulta?: (suspendida: boolean) => void }): DibujoArea {
  const { mapa } = opts;

  const barra = document.createElement('div');
  barra.className = 'medir-barra';
  barra.hidden = true;
  barra.innerHTML = `
    <div class="medir-caja vidrio" role="toolbar" aria-label="Dibujar el área">
      <div class="medir-titulo"><span class="etiqueta-sec">Área afectada</span><span class="medir-subtitulo"></span></div>
      <div class="medir-acciones">
        <button type="button" class="medir-btn" data-accion="deshacer" aria-label="Deshacer punto" title="Deshacer punto">${iconoDeshacer(18)}</button>
        <button type="button" class="medir-guardar" data-accion="guardar" title="Guardar el área">${iconoCheck(14)}<span>Guardar</span></button>
        <button type="button" class="medir-btn medir-cerrar" data-accion="cerrar" aria-label="Cancelar" title="Cancelar">${iconoCerrar(18)}</button>
      </div>
    </div>`;
  const pildora = document.createElement('div');
  pildora.className = 'medir-pildora';
  pildora.hidden = true;
  pildora.innerHTML = `
    <div class="medir-pildora-caja vidrio" role="status">
      <span class="medir-etiqueta">Superficie:</span>
      <span class="medir-valor dato-mono"></span>
      <span class="medir-ayuda">Toca el mapa</span>
    </div>`;
  document.body.append(barra, pildora);
  const subtitulo = barra.querySelector<HTMLElement>('.medir-subtitulo')!;
  const valor = pildora.querySelector<HTMLElement>('.medir-valor')!;

  if (!mapa.getPane('medicion')) mapa.createPane('medicion').style.zIndex = '455';
  const dibujo = L.layerGroup().addTo(mapa);
  let activa = false;
  let puntos: L.LatLng[] = [];
  let terminar: ((r: string | undefined) => void) | null = null;

  const vertices = (): Vertice[] => puntos.map((p) => ({ lat: p.lat, lon: p.lng }));

  function repintar(): void {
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
    if (puntos.length >= 3) {
      L.polygon(puntos, { pane: 'medicion', interactive: false, color: COLOR_TRAZO, weight: 2, fillColor: COLOR_TRAZO, fillOpacity: 0.18 }).addTo(dibujo);
    } else if (puntos.length === 2) {
      L.polyline(puntos, { pane: 'medicion', interactive: false, color: COLOR_TRAZO, weight: 2.5, dashArray: '5, 5' }).addTo(dibujo);
    }
    valor.textContent = puntos.length < 3 ? '0 m²' : textoArea(areaM2(vertices()));
  }

  const alTocarMapa = (ev: L.LeafletMouseEvent): void => {
    puntos.push(ev.latlng);
    repintar();
  };
  // Escape cancela el dibujo y no llega a las superficies (que cerrarían la ficha oculta).
  const alTeclado = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Escape') return;
    ev.stopImmediatePropagation();
    cerrar(undefined);
  };

  function cerrar(resultado: string | undefined): void {
    if (!activa) return;
    activa = false;
    puntos = [];
    dibujo.clearLayers();
    barra.hidden = true;
    pildora.hidden = true;
    document.body.classList.remove('midiendo', 'dibujando-area');
    mapa.getContainer().classList.remove('midiendo-mapa');
    mapa.off('click', alTocarMapa);
    window.removeEventListener('keydown', alTeclado, true);
    opts.suspenderConsulta?.(false);
    const f = terminar;
    terminar = null;
    f?.(resultado);
  }

  function guardar(): void {
    const v = vertices();
    const problema = problemaDePoligono(v);
    if (problema) {
      mostrarAviso(problema, 'error');
      return;
    }
    cerrar(poligonoATexto(v));
  }

  barra.querySelector('[data-accion="deshacer"]')!.addEventListener('click', () => {
    puntos.pop();
    repintar();
  });
  barra.querySelector('[data-accion="guardar"]')!.addEventListener('click', guardar);
  barra.querySelector('[data-accion="cerrar"]')!.addEventListener('click', () => cerrar(undefined));

  return {
    dibujar(p) {
      if (activa) return Promise.resolve(undefined);
      return new Promise((resolver) => {
        activa = true;
        terminar = resolver;
        puntos = (p.inicial ?? []).map((v) => L.latLng(v.lat, v.lon));
        subtitulo.textContent = p.titulo;
        mapa.closePopup();
        // Vista: el polígono que se edita, o el punto de la ficha.
        if (puntos.length >= 3) mapa.fitBounds(L.latLngBounds(puntos), { padding: [60, 60], maxZoom: 19, animate: false });
        else if (p.centro) mapa.setView([p.centro.lat, p.centro.lon], Math.max(mapa.getZoom(), FORMULARIOS.zoomAlAbrir), { animate: false });
        barra.hidden = false;
        pildora.hidden = false;
        document.body.classList.add('midiendo', 'dibujando-area');
        mapa.getContainer().classList.add('midiendo-mapa');
        mapa.on('click', alTocarMapa);
        window.addEventListener('keydown', alTeclado, true);
        opts.suspenderConsulta?.(true); // tocar una geometría no debe abrir su ventana de atributos
        repintar();
      });
    },
    cancelar() {
      cerrar(undefined);
    },
  };
}
