import type { Fuente } from '@/domain/capas/catalogo';

/**
 * Matemática de teselas para la ortofoto sin conexión. Es la MISMA cuadrícula que usa Leaflet (Web Mercator, teselas de 256 px,
 * x e y desde la esquina noroeste), así que una tesela guardada con la clave z/x/y es la que el mapa pide después.
 * Sin Leaflet ni navegador: se puede probar con node.
 */
export const LADO_TESELA = 256;
const R_TIERRA = 6378137;
const MITAD_MUNDO = Math.PI * R_TIERRA; // 20037508.34 m

/** Recuadro geográfico en grados. */
export interface Limites {
  sur: number;
  oeste: number;
  norte: number;
  este: number;
}

/** Teselas de un nivel de zoom: columnas x0..x1 y filas y0..y1 (ambas incluidas). */
export interface RangoNivel {
  z: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const MAX_LAT = 85.0511287798;

const acotar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const columnaDeLon = (lon: number, z: number): number => {
  const n = 2 ** z;
  return acotar(Math.floor(((lon + 180) / 360) * n), 0, n - 1);
};

export const filaDeLat = (lat: number, z: number): number => {
  const n = 2 ** z;
  const r = (acotar(lat, -MAX_LAT, MAX_LAT) * Math.PI) / 180;
  return acotar(Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n), 0, n - 1);
};

/** Teselas que cubren el recuadro en cada nivel pedido. */
export function rangosDe(l: Limites, niveles: readonly number[]): RangoNivel[] {
  return niveles.map((z) => ({
    z,
    x0: columnaDeLon(Math.min(l.oeste, l.este), z),
    x1: columnaDeLon(Math.max(l.oeste, l.este), z),
    y0: filaDeLat(Math.max(l.sur, l.norte), z), // el norte tiene la fila menor
    y1: filaDeLat(Math.min(l.sur, l.norte), z),
  }));
}

export const contarRango = (r: RangoNivel): number => (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
export const contarTeselas = (rangos: readonly RangoNivel[]): number => rangos.reduce((s, r) => s + contarRango(r), 0);

/** Niveles que se guardan: el máximo siempre; con `alejadas`, también los de menos zoom hasta `zoomMin`. */
export function nivelesDeZona(zoomMax: number, alejadas: boolean, zoomMin: number): number[] {
  const lista = [zoomMax];
  if (alejadas) for (let z = zoomMax - 1; z >= zoomMin; z--) lista.push(z);
  return lista.sort((a, b) => a - b);
}

export interface CoordTesela {
  z: number;
  x: number;
  y: number;
}

/** Recorre las teselas de los rangos (nivel a nivel, fila a fila) sin construir una lista gigante. */
export function* recorrer(rangos: readonly RangoNivel[]): Generator<CoordTesela> {
  for (const r of rangos) {
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) yield { z: r.z, x, y };
    }
  }
}

export const dentroDeRangos = (rangos: readonly RangoNivel[], z: number, x: number, y: number): boolean =>
  rangos.some((r) => r.z === z && x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);

/** Clave con la que se guarda una tesela: fuente/z/x/y. */
export const claveTesela = (fuente: string, z: number, x: number, y: number): string => `${fuente}/${z}/${x}/${y}`;

/** Caja de una tesela en metros Web Mercator: [xmin, ymin, xmax, ymax]. */
export function cajaDeTesela(z: number, x: number, y: number): [number, number, number, number] {
  const lado = (2 * MITAD_MUNDO) / 2 ** z;
  const x0 = -MITAD_MUNDO + x * lado;
  const y1 = MITAD_MUNDO - y * lado;
  return [x0, y1 - lado, x0 + lado, y1];
}

/** Dirección WMS de una tesela, con los mismos parámetros que pide Leaflet al dibujar el mapa. */
export function urlDeTesela(f: Fuente, z: number, x: number, y: number): string {
  // Servicio de teselas (XYZ / WMTS): la dirección lleva {z}, {x} e {y}
  if (f.tipo === 'xyz') return f.url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  const [x0, y0, x1, y1] = cajaDeTesela(z, x, y);
  const mayus = f.mayusculas;
  const k = (n: string) => (mayus ? n.toUpperCase() : n);
  const p = new URLSearchParams();
  p.set(k('service'), 'WMS');
  p.set(k('request'), 'GetMap');
  p.set(k('layers'), f.capas);
  p.set(k('styles'), '');
  p.set(k('format'), f.formato);
  p.set(k('transparent'), String(f.transparente));
  p.set(k('version'), f.version);
  p.set(k('width'), String(LADO_TESELA));
  p.set(k('height'), String(LADO_TESELA));
  p.set(f.version === '1.3.0' ? k('crs') : k('srs'), 'EPSG:3857');
  p.set(k('bbox'), `${x0},${y0},${x1},${y1}`);
  return `${f.url}?${p.toString()}`;
}

/** Lado aproximado, en metros sobre el terreno, de una tesela de ese zoom a esa latitud. */
export const ladoTeselaMetros = (z: number, lat: number): number =>
  ((2 * MITAD_MUNDO) / 2 ** z) * Math.cos((lat * Math.PI) / 180);

/** Ancho y alto del recuadro en kilómetros (sobre el terreno). */
export function tamanoKm(l: Limites): { ancho: number; alto: number } {
  const lat = (l.sur + l.norte) / 2;
  const kmLat = 111.32;
  return {
    ancho: Math.abs(l.este - l.oeste) * kmLat * Math.cos((lat * Math.PI) / 180),
    alto: Math.abs(l.norte - l.sur) * kmLat,
  };
}
