import L from 'leaflet';
import { leerTesela } from '@/data/mapaOffline/almacen';

/** Imagen transparente de 1×1: donde no hay tesela, para no mostrar el icono de «imagen rota». */
export const TESELA_VACIA = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

type CapaConFuente = L.GridLayer & { fuenteOffline: string };

/** Solo lo guardado en el móvil (nunca pide a la red): si no está, la tesela queda transparente. */
function createTile(this: CapaConFuente, coords: L.Coords, hecho: L.DoneCallback): HTMLElement {
  const img = document.createElement('img');
  img.alt = '';
  img.setAttribute('role', 'presentation');
  leerTesela(this.fuenteOffline, coords.z, coords.x, coords.y)
    .catch(() => undefined)
    .then((datos) => {
      const url = datos ? URL.createObjectURL(new Blob([datos], { type: 'image/jpeg' })) : null;
      const fin = () => {
        if (url) URL.revokeObjectURL(url);
        img.onload = img.onerror = null;
        hecho(undefined, img);
      };
      img.onload = img.onerror = fin;
      img.src = url ?? TESELA_VACIA;
    });
  return img;
}

const CapaGuardada = (L.GridLayer as unknown as { extend(p: object): new (o: L.GridLayerOptions) => CapaConFuente }).extend({ createTile });

/** Capa de respaldo con las teselas descargadas. Por encima de `maxNativeZoom` Leaflet las estira. */
export function crearCapaGuardada(opciones: L.GridLayerOptions, fuenteOffline: string): L.GridLayer {
  const capa = new CapaGuardada(opciones);
  capa.fuenteOffline = fuenteOffline;
  return capa;
}
