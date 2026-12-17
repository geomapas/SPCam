import L from 'leaflet';
import { leerTesela } from '@/data/mapaOffline/almacen';

/** Imagen transparente de 1×1: se pone donde falta una tesela y no hay red, para no mostrar el icono de «imagen rota». */
const VACIA = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Ojo: Leaflet mete en la dirección WMS cualquier opción que no conozca, así que la fuente NO se pasa como opción sino como propiedad. */
type CapaConFuente = L.TileLayer & { fuenteOffline: string };

/** createTile compartido: mira primero la tesela guardada y, si no está, la pide a la red como siempre. */
function createTile(this: CapaConFuente, coords: L.Coords, hecho: L.DoneCallback): HTMLElement {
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
}

type Extensible<O> = new (url: string, opciones: O) => CapaConFuente;
const ampliar = <O>(base: unknown): Extensible<O> => (base as { extend(p: object): Extensible<O> }).extend({ createTile });
const CapaWmsOffline = ampliar<L.WMSOptions>(L.TileLayer.WMS);
const CapaXyzOffline = ampliar<L.TileLayerOptions>(L.TileLayer);

export function crearCapaWmsOffline(url: string, opciones: L.WMSOptions, fuenteOffline: string): L.TileLayer {
  const capa = new CapaWmsOffline(url, opciones);
  capa.fuenteOffline = fuenteOffline;
  return capa;
}

export function crearCapaXyzOffline(url: string, opciones: L.TileLayerOptions, fuenteOffline: string): L.TileLayer {
  const capa = new CapaXyzOffline(url, opciones);
  capa.fuenteOffline = fuenteOffline;
  return capa;
}
