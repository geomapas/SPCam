/**
 * Filtro por lo observado (especie, estadio y densidad). Cada especie observada es una fila (en saltamontes con su estadio y su
 * densidad); un control cumple el filtro si **una misma fila** cumple a la vez todo lo que se pida. Así «Dociostaurus en N3 con
 * ≥ 5 ind/m²» no se cumple porque haya Dociostaurus en N1 y otra especie con 5 en N3.
 */
export interface FilaObservada {
  clave: string;
  estadio: string | null;
  densidad: number | null;
}

export interface FiltroEspecies {
  especies: Set<string>;
  estadios: Set<string>;
  densMin: number | null;
  densMax: number | null;
}

export const filtroEspeciesVacio = (): FiltroEspecies => ({ especies: new Set(), estadios: new Set(), densMin: null, densMax: null });

/** Cuántos de los tres criterios (especie, estadio, densidad) están puestos. */
export const criteriosActivos = (f: FiltroEspecies): number =>
  (f.especies.size ? 1 : 0) + (f.estadios.size ? 1 : 0) + (f.densMin !== null || f.densMax !== null ? 1 : 0);

export function cumpleEspecies(filas: FilaObservada[], f: FiltroEspecies): boolean {
  if (criteriosActivos(f) === 0) return true;
  const conDensidad = f.densMin !== null || f.densMax !== null;
  return filas.some((x) => {
    if (f.especies.size && !f.especies.has(x.clave)) return false;
    if (f.estadios.size && (x.estadio === null || !f.estadios.has(x.estadio))) return false;
    if (conDensidad) {
      if (x.densidad === null) return false;
      if (f.densMin !== null && x.densidad < f.densMin) return false;
      if (f.densMax !== null && x.densidad > f.densMax) return false;
    }
    return true;
  });
}

/** Número escrito por el usuario («5», «5,5», «5.5») → número, o null si está vacío o no es válido. */
export function leerNumero(t: string): number | null {
  const n = Number(t.trim().replace(',', '.'));
  return t.trim() === '' || !Number.isFinite(n) || n < 0 ? null : n;
}
