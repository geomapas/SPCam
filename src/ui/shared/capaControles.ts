import L from 'leaflet';
import type { Vertice } from '@/domain/medicion';

/** Un polígono de control para dibujar en el mapa (web y móvil). */
export interface ControlEnMapa {
  id: string;
  rotulo: string;
  vertices: Vertice[];
  /** Línea de detalle para el globo («5 puntos · 12,3 ind/m²»). */
  detalle: string;
  /** Aún no está en la nube (móvil): se dibuja más tenue. */
  pendiente?: boolean;
}

/** Los trazos de Leaflet necesitan un color real: se resuelve el token con el tema actual. */
function color(token: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || '#f59e0b';
}

/**
 * Capa con los polígonos de control: contorno discontinuo (ámbar vivo) con el nombre al pasar el ratón. Al pulsar uno se avisa con su id
 * (el que llama decide qué enseñar: detalle y «Deshacer»). `suspendida` evita que un toque abra algo mientras se dibuja.
 */
export function montarCapaControles(opts: { mapa: L.Map; alPulsar: (id: string) => void }): {
  pintar(lista: ControlEnMapa[]): void;
  /** Acerca el mapa al control. */
  irA(id: string): void;
} {
  const capa = L.layerGroup().addTo(opts.mapa);
  const porId = new Map<string, L.Polygon>();
  return {
    pintar(lista) {
      capa.clearLayers();
      porId.clear();
      const c = color('--ambar-vivo');
      for (const x of lista) {
        if (x.vertices.length < 3) continue;
        const pol = L.polygon(
          x.vertices.map((v) => L.latLng(v.lat, v.lon)),
          { color: c, weight: 2.5, dashArray: '8 6', fillColor: c, fillOpacity: x.pendiente ? 0.05 : 0.12, opacity: x.pendiente ? 0.6 : 1 },
        )
          .bindTooltip(`${x.rotulo} · ${x.detalle}`, { sticky: true })
          .on('click', (ev) => {
            L.DomEvent.stopPropagation(ev); // no debe llegar al mapa (que podría estar dibujando algo)
            opts.alPulsar(x.id);
          })
          .addTo(capa);
        porId.set(x.id, pol);
      }
    },
    irA(id) {
      const p = porId.get(id);
      if (p) opts.mapa.fitBounds(p.getBounds(), { padding: [80, 80], maxZoom: 18, animate: false });
    },
  };
}
