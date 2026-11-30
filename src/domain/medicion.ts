import { distanciaM } from '@/domain/tracks/geo';

/** Vértice de una medición (grados). */
export interface Vertice {
  lat: number;
  lon: number;
}

export type ModoMedicion = 'area' | 'linea';

/** Longitud en metros de la línea que une los vértices en orden. */
export function longitudLineaM(v: Vertice[]): number {
  let total = 0;
  for (let i = 1; i < v.length; i++) total += distanciaM(v[i - 1]!, v[i]!);
  return total;
}

/**
 * Superficie en m² del polígono que cierra los vértices (esfera de radio WGS84, como en el diseño de referencia).
 * Con menos de 3 vértices es 0.
 */
export function areaM2(v: Vertice[]): number {
  if (v.length < 3) return 0;
  const R = 6378137;
  const rad = Math.PI / 180;
  let suma = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i]!;
    const b = v[(i + 1) % v.length]!;
    suma += (b.lon - a.lon) * rad * (2 + Math.sin(a.lat * rad) + Math.sin(b.lat * rad));
  }
  return Math.abs((suma * R * R) / 2);
}

const num = (x: number, dec: number) =>
  x.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** «1,25 ha» a partir de una hectárea; por debajo, «850 m²». */
export function textoArea(m2: number): string {
  return m2 >= 10000 ? `${num(m2 / 10000, 2)} ha` : `${num(m2, 0)} m²`;
}

/** «1,25 km» a partir de un kilómetro; por debajo, «85,3 m». */
export function textoLongitud(m: number): string {
  return m >= 1000 ? `${num(m / 1000, 2)} km` : `${num(m, 1)} m`;
}

/** Resultado de la medición en texto, según el modo. Sin vértices suficientes, un cero con su unidad. */
export function textoMedicion(modo: ModoMedicion, v: Vertice[]): string {
  return modo === 'area' ? (v.length < 3 ? '0,00 ha' : textoArea(areaM2(v))) : textoLongitud(longitudLineaM(v));
}

/** Mínimo de vértices para poder guardar. */
export const minimoVertices = (modo: ModoMedicion): number => (modo === 'area' ? 3 : 2);
