import type { RegistroLocal } from '@/domain/formularios/tipos';

/**
 * Reglas de los rodales (polígonos hechos por el técnico en campo).
 * Solo se pueden unir puntos con ortópteros; además, de momento, basta cualquier densidad mayor que 0: cuando los gestores
 * definan qué es «densidad alta», se cambia SOLO este número (ind/m² del punto = animales totales / superficie del transecto).
 */
export const DENSIDAD_MINIMA_RODAL_IND_M2 = 0;

const SUPERFICIE_POR_DEFECTO_M2 = 20;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

interface FilaEspecie {
  especie: string;
  estadio: string;
  animales: number;
}

/** Filas de especie (ortópteros) de una ficha de Langosta: solo las que tienen especie y número de animales. */
export function filasOrtopteros(r: Pick<RegistroLocal, 'valores' | 'filas'>): FilaEspecie[] {
  if (r.valores['presencia_saltamontes'] !== 'SI') return [];
  const salida: FilaEspecie[] = [];
  for (const f of r.filas['ESPECIES_LANGOSTA'] ?? []) {
    const especie = f.valores['especie'];
    const animales = num(f.valores['animales_20m2']);
    if (typeof especie !== 'string' || animales === null) continue;
    const e = f.valores['estadio'];
    salida.push({ especie, estadio: typeof e === 'string' ? (/^N\d$/.test(e) ? 'NINFA' : e) : '', animales });
  }
  return salida;
}

/** ¿Un punto sirve para un rodal? Tiene ortópteros y su densidad supera el mínimo. */
export function sirveParaRodal(r: Pick<RegistroLocal, 'valores' | 'filas'>): boolean {
  const filas = filasOrtopteros(r);
  if (filas.length === 0) return false;
  const total = filas.reduce((s, f) => s + f.animales, 0);
  const sup = num(r.valores['superficie_m2']) ?? SUPERFICIE_POR_DEFECTO_M2;
  return total > 0 && total / sup > DENSIDAD_MINIMA_RODAL_IND_M2;
}

export interface ResumenRodal {
  puntos: number;
  animales: number;
  densidad: number;
  especies: Array<{ especie: string; puntos: number; animales: number; densidad: number; estadios: Array<{ estadio: string; animales: number }> }>;
}

/** Resumen de ortópteros de un rodal. Misma regla que la API: animales de la especie / (puntos donde aparece × superficie del transecto). */
export function resumirRodal(registros: Array<Pick<RegistroLocal, 'valores' | 'filas'>>): ResumenRodal {
  const por = new Map<string, { puntos: number; animales: number; sup: number; est: Map<string, number> }>();
  let animales = 0;
  let superficie = 0;
  for (const r of registros) {
    const sup = num(r.valores['superficie_m2']) ?? SUPERFICIE_POR_DEFECTO_M2;
    superficie += sup;
    const vistas = new Set<string>();
    for (const f of filasOrtopteros(r)) {
      animales += f.animales;
      const e = por.get(f.especie) ?? { puntos: 0, animales: 0, sup: 0, est: new Map<string, number>() };
      if (!vistas.has(f.especie)) {
        vistas.add(f.especie);
        e.puntos++;
        e.sup += sup;
      }
      e.animales += f.animales;
      e.est.set(f.estadio, (e.est.get(f.estadio) ?? 0) + f.animales);
      por.set(f.especie, e);
    }
  }
  return {
    puntos: registros.length,
    animales,
    densidad: superficie > 0 ? animales / superficie : 0,
    especies: [...por.entries()]
      .map(([especie, e]) => ({
        especie,
        puntos: e.puntos,
        animales: e.animales,
        densidad: e.sup > 0 ? e.animales / e.sup : 0,
        estadios: [...e.est.entries()].map(([estadio, n]) => ({ estadio, animales: n })).sort((a, b) => a.estadio.localeCompare(b.estadio)),
      }))
      .sort((a, b) => a.especie.localeCompare(b.especie)),
  };
}
