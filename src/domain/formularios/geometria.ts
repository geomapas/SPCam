import { areaM2, type Vertice } from '@/domain/medicion';

/**
 * Respuestas de tipo GEOMETRIA: un polígono dibujado en el mapa. Se guarda como el texto de una geometría GeoJSON
 * `Polygon` (un solo anillo cerrado, coordenadas [lon, lat]); es lo que acepta la API y lo que va a `valor_texto`.
 */

const redondear = (n: number): number => Math.round(n * 1e7) / 1e7; // ~1 cm

/** Texto GeoJSON del polígono que cierra los vértices (el anillo se cierra repitiendo el primero). */
export function poligonoATexto(v: Vertice[]): string {
  const anillo = v.map((p) => [redondear(p.lon), redondear(p.lat)]);
  anillo.push(anillo[0] as number[]);
  return JSON.stringify({ type: 'Polygon', coordinates: [anillo] });
}

/** Vértices (sin repetir el cierre) de un valor guardado, o null si no es un polígono simple de este tipo. */
export function textoAPoligono(valor: unknown): Vertice[] | null {
  if (typeof valor !== 'string' || valor === '') return null;
  let g: unknown;
  try {
    g = JSON.parse(valor);
  } catch {
    return null;
  }
  if (typeof g !== 'object' || g === null) return null;
  const o = g as { type?: unknown; coordinates?: unknown };
  if (o.type !== 'Polygon' || !Array.isArray(o.coordinates) || o.coordinates.length === 0) return null;
  const anillo: unknown = o.coordinates[0];
  if (!Array.isArray(anillo) || anillo.length < 4) return null;
  const v: Vertice[] = [];
  for (const c of anillo as unknown[]) {
    if (!Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number') return null;
    if (!Number.isFinite(c[0]) || !Number.isFinite(c[1]) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90) return null;
    v.push({ lon: c[0], lat: c[1] });
  }
  const ini = v[0] as Vertice;
  const fin = v[v.length - 1] as Vertice;
  if (ini.lon !== fin.lon || ini.lat !== fin.lat) return null;
  v.pop();
  return v;
}

/** Orientación de c respecto al segmento a→b (>0 izquierda, <0 derecha, 0 alineado). */
function giro(a: Vertice, b: Vertice, c: Vertice): number {
  return (b.lon - a.lon) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lon - a.lon);
}

function seCruzan(a: Vertice, b: Vertice, c: Vertice, d: Vertice): boolean {
  const d1 = giro(a, b, c);
  const d2 = giro(a, b, d);
  const d3 = giro(c, d, a);
  const d4 = giro(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** true si algún lado del polígono corta a otro que no es contiguo (un «lazo»). */
export function seAutointersecta(v: Vertice[]): boolean {
  const n = v.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // lados contiguos
      if (seCruzan(v[i] as Vertice, v[(i + 1) % n] as Vertice, v[j] as Vertice, v[(j + 1) % n] as Vertice)) return true;
    }
  }
  return false;
}

/** Por qué no sirve un polígono dibujado (texto para el técnico), o null si es válido. */
export function problemaDePoligono(v: Vertice[]): string | null {
  if (v.length < 3) return 'Marca al menos 3 puntos';
  if (seAutointersecta(v)) return 'Los lados se cruzan; corrige los puntos'; // antes que el área: en un lazo el área sale casi 0
  if (areaM2(v) < 1) return 'El área es demasiado pequeña';
  return null;
}

/** Problema de un valor guardado (para validar la ficha al completarla), o null si es válido. */
export function problemaDeValor(valor: unknown): string | null {
  const v = textoAPoligono(valor);
  return v ? problemaDePoligono(v) : 'El área no es válida';
}
