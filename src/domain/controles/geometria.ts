import type { Vertice } from '@/domain/medicion';

/** true si el punto cae dentro del polígono (trazado de rayos; un punto justo en el borde puede salir en cualquiera de los dos lados). */
export function puntoEnPoligono(p: Vertice, poligono: Vertice[]): boolean {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i] as Vertice;
    const b = poligono[j] as Vertice;
    if (a.lat > p.lat !== b.lat > p.lat && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) dentro = !dentro;
  }
  return dentro;
}

/** Centro aproximado del contorno (media de los vértices), para colocar una etiqueta. */
export function centroDe(v: Vertice[]): Vertice {
  const n = v.length || 1;
  return { lat: v.reduce((s, p) => s + p.lat, 0) / n, lon: v.reduce((s, p) => s + p.lon, 0) / n };
}

/** Los puntos unibles (LIBRES) que caen dentro del contorno. */
export function puntosDentro<T extends { lat: number; lon: number; estado: string }>(poligono: Vertice[], puntos: T[]): T[] {
  return puntos.filter((p) => p.estado === 'LIBRE' && puntoEnPoligono(p, poligono));
}

/** Nombre automático de un rodal nuevo: «Rodal ABC-20261214-1032» (el código es el del técnico, si lo tiene). */
export function nombreRodal(ahora: number, codigo?: string | null): string {
  const d = new Date(ahora);
  const dos = (n: number): string => String(n).padStart(2, '0');
  return `Rodal ${codigo ? `${codigo}-` : ''}${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}`;
}

/** Nombre sugerido para un control nuevo: «Control 14/12/2026 10:32». */
export function nombreSugerido(ahora: number): string {
  const d = new Date(ahora);
  const dos = (n: number): string => String(n).padStart(2, '0');
  return `Control ${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}
