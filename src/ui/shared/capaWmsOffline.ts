import L from 'leaflet';
import { leerTesela } from '@/data/mapaOffline/almacen';

/** Imagen transparente de 1×1: se pone donde falta una tesela y no hay red, para no mostrar el icono de «imagen rota». */
const VACIA = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Ojo: Leaflet mete en la dirección WMS cualquier opción que no conozca, así que la fuente NO se pasa como opción sino como propiedad. */
type CapaConFuente = L.TileLayer.WMS & { fuenteOffline: string };
type ConstructorWms = new (url: string, opciones: L.WMSOptions) => CapaConFuente;

/**
 * Capa WMS que, antes de pedir una tesela al servidor, mira si está guardada en el móvil (ortofoto sin conexión).
 * Si está, la usa (sin gastar datos y sin red); si no, la pide como siempre (y sin red queda un hueco).
 */
const CapaWmsOffline = (L.TileLayer.WMS as unknown as { extend(p: object): ConstructorWms }).extend({
  createTile(this: CapaConFuente, coords: L.Coords, hecho: L.DoneCallback): HTMLElement {
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('role', 'presentation');
    let url: string | null = null;
    const soltar = () => {
      if (url) URL.revokeObjectURL(url);
      url = null;
    };
    const pedirALaRed = () => {
      img.onload = () => hecho(undefined, img);
      img.onerror = () => {
        img.onerror = null;
        img.src = VACIA;
        hecho(new Error('tesela no disponible'), img);
      };
      img.src = this.getTileUrl(coords);
    };
    leerTesela(this.fuenteOffline, coords.z, coords.x, coords.y)
      .then((datos) => {
        if (!datos) return pedirALaRed();
        url = URL.createObjectURL(new Blob([datos], { type: 'image/jpeg' }));
        img.onload = () => {
          soltar();
          hecho(undefined, img);
        };
        img.onerror = () => {
          soltar();
          pedirALaRed();
        };
        img.src = url;
      })
      .catch(pedirALaRed);
    return img;
  },
});

export function crearCapaWmsOffline(url: string, opciones: L.WMSOptions, fuenteOffline: string): L.TileLayer.WMS {
  const capa = new CapaWmsOffline(url, opciones);
  capa.fuenteOffline = fuenteOffline;
  return capa;
}
