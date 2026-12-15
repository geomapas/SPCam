import { Capacitor } from '@capacitor/core';
import L from 'leaflet';
import { iconoCerrar, iconoNavegar } from './iconos';
import type { MapaApp } from './mapa';

/** true en la versión móvil (APK o web del técnico). En el escritorio del gestor no se ofrece. En el APK abre la app de Google Maps; en un navegador del móvil, Google Maps en otra pestaña. */
export const hayNavegacion = (): boolean => __DESTINO__ === 'tecnico';

export interface HerramientaNavegar {
  /** Abre la barra y espera a que se toque el mapa. */
  iniciar(): void;
  detener(): void;
  readonly activa: boolean;
}

const COLOR = '#d9f99d'; // lima, como Medir

/** Enlace de Google Maps que marca la posición (desde ahí se pide la ruta). Android lo abre en la app de Google Maps. */
export const enlaceGoogleMaps = (lat: number, lon: number): string =>
  `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`;

/**
 * Herramienta «Ir con Google Maps» (solo Android). Barra arriba como Medir; al tocar un punto del mapa sale un popup con el botón
 * «Ir a Google Maps». Al pulsarlo se abre Google Maps con el punto marcado y la herramienta se cierra sola (barra, marca y popup).
 */
export function montarNavegar(opts: { app: MapaApp; alCambiar?: (activa: boolean) => void }): HerramientaNavegar {
  const { app } = opts;
  const mapa = app.map;

  const barra = document.createElement('div');
  barra.className = 'medir-barra';
  barra.hidden = true;
  barra.innerHTML = `
    <div class="medir-caja vidrio" role="toolbar" aria-label="Ir con Google Maps">
      <div class="medir-titulo"><span class="etiqueta-sec">Navegar</span><span class="medir-subtitulo">Toca el punto de destino</span></div>
      <div class="medir-acciones">
        <button type="button" class="medir-btn medir-cerrar" data-accion="cerrar" aria-label="Cerrar" title="Cerrar">${iconoCerrar(18)}</button>
      </div>
    </div>`;
  document.body.append(barra);

  if (!mapa.getPane('medicion')) mapa.createPane('medicion').style.zIndex = '455';
  const marca = L.layerGroup().addTo(mapa);
  let activa = false;

  function abrirGoogleMaps(p: L.LatLng): void {
    const url = enlaceGoogleMaps(p.lat, p.lng);
    detener(); // la herramienta se cierra antes de salir de la app
    // Capacitor entrega a Android cualquier dirección externa (se abre en Google Maps); fuera de la app, pestaña nueva.
    if (Capacitor.isNativePlatform()) window.location.assign(url);
    else window.open(url, '_blank', 'noopener');
  }

  const alTocarMapa = (ev: L.LeafletMouseEvent): void => {
    const p = ev.latlng;
    marca.clearLayers();
    L.circleMarker(p, { pane: 'medicion', interactive: false, radius: 7, color: '#090a0c', weight: 2, fillColor: COLOR, fillOpacity: 1 }).addTo(marca);
    const cont = document.createElement('div');
    cont.className = 'popup-navegar';
    const coords = document.createElement('div');
    coords.className = 'popup-navegar-coords dato-mono';
    coords.textContent = `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
    const ir = document.createElement('button');
    ir.type = 'button';
    ir.className = 'btn btn-acento popup-navegar-ir';
    ir.innerHTML = `<span style="display:inline-flex;margin-right:8px">${iconoNavegar(16)}</span>`;
    ir.append(document.createTextNode('Ir a Google Maps'));
    ir.addEventListener('click', () => abrirGoogleMaps(p));
    cont.append(coords, ir);
    L.popup({ closeButton: true, autoClose: true, closeOnClick: false, offset: [0, -4] }).setLatLng(p).setContent(cont).openOn(mapa);
  };

  function detener(): void {
    if (!activa) return;
    activa = false;
    marca.clearLayers();
    mapa.closePopup();
    barra.hidden = true;
    document.body.classList.remove('midiendo', 'navegando');
    mapa.getContainer().classList.remove('midiendo-mapa');
    mapa.off('click', alTocarMapa);
    app.suspenderConsulta(false);
    opts.alCambiar?.(false);
  }

  function iniciar(): void {
    if (activa || !hayNavegacion()) return;
    activa = true;
    mapa.closePopup();
    barra.hidden = false;
    document.body.classList.add('midiendo', 'navegando');
    mapa.getContainer().classList.add('midiendo-mapa');
    mapa.on('click', alTocarMapa);
    app.suspenderConsulta(true); // tocar una geometría no debe abrir su ventana de atributos
    opts.alCambiar?.(true);
  }

  barra.querySelector('[data-accion="cerrar"]')!.addEventListener('click', detener);

  return {
    iniciar,
    detener,
    get activa() {
      return activa;
    },
  };
}
