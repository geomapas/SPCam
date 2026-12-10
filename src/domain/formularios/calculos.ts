import { FORMULARIOS } from '@/config';
import type { FilaLocal, RegistroLocal } from './tipos';

/**
 * Cálculos predefinidos: la definición del formulario solo dice cuál usar (`calculo`); la fórmula vive aquí,
 * en el código de la app, para que el técnico no pueda cambiarla. Devuelven null si no se pueden calcular aún.
 */
export interface ContextoCalculo {
  reg: RegistroLocal;
  /** Solo en preguntas de un bloque repetible: la fila que se calcula. */
  fila?: FilaLocal;
  /** Si el bloque repetible de especies está visible (presencia = SÍ). */
  bloqueVisible(codigo: string): boolean;
}

const BLOQUE_ESPECIES = 'ESPECIES_LANGOSTA';
const redondear = (n: number): number => Math.round(n * 10_000) / 10_000;
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Animales de todas las filas de especies; si no hay presencia, 0. */
function animalesTotal(c: ContextoCalculo): number {
  if (!c.bloqueVisible(BLOQUE_ESPECIES)) return 0;
  return (c.reg.filas[BLOQUE_ESPECIES] ?? []).reduce((s, f) => s + (numero(f.valores['animales_20m2']) ?? 0), 0);
}

export const CALCULOS: Record<string, (c: ContextoCalculo) => number | null> = {
  /** Animales en 20 m² de una fila / superficie del transecto. */
  LANG_DENSIDAD_FILA: (c) => {
    const n = numero(c.fila?.valores['animales_20m2']);
    return n === null ? null : redondear(n / FORMULARIOS.superficieTransectoM2);
  },
  LANG_ANIMALES_TOTAL: (c) => animalesTotal(c),
  LANG_SUPERFICIE_M2: () => FORMULARIOS.superficieTransectoM2,
  /** Total de animales / superficie. Sin presencia: 0. */
  LANG_DENSIDAD: (c) => redondear(animalesTotal(c) / FORMULARIOS.superficieTransectoM2),
};
