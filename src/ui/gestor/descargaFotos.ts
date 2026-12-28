import { zipSync } from 'fflate';
import { archivoFoto, detalleRegistro, type ResumenRegistro } from '@/data/api/lecturaApi';
import { etiquetaRegistro } from '@/domain/formularios/detalle';
import { nombreArchivoSeguro, nombresFotos } from '@/domain/nombres';

/** Máximo de fotos por zip: más pesaría demasiado para armarlo en el navegador. */
export const MAX_FOTOS_ZIP = 300;

/**
 * Zip con las fotos de las fichas dadas, cada una llamada `<punto>_<n>.jpg`. `progreso` recibe «hechas de total».
 * Devuelve null si no hay fotos. Lanza Error si hay más de MAX_FOTOS_ZIP.
 */
export async function zipDeFotos(lista: ResumenRegistro[], progreso: (hechas: number, total: number) => void): Promise<Uint8Array | null> {
  const conFotos = lista.filter((r) => r.fotos > 0);
  const total = conFotos.reduce((n, r) => n + r.fotos, 0);
  if (total === 0) return null;
  if (total > MAX_FOTOS_ZIP) throw new Error(`Hay ${total} fotos: el máximo por descarga es ${MAX_FOTOS_ZIP}. Afina los filtros (fechas, técnico…).`);
  const archivos: Record<string, Uint8Array> = {};
  let hechas = 0;
  progreso(0, total);
  for (const r of conFotos) {
    const d = await detalleRegistro(r.id);
    const base = nombreArchivoSeguro(r.nombre_punto || etiquetaRegistro(r));
    const nombres = nombresFotos(base, d.fotos.map((f) => f.numero));
    for (let i = 0; i < d.fotos.length; i += 3) {
      await Promise.all(
        d.fotos.slice(i, i + 3).map(async (f, k) => {
          const bytes = new Uint8Array(await (await archivoFoto(r.id, f.id)).arrayBuffer());
          let nombre = `${nombres[i + k]}.jpg`;
          while (archivos[nombre]) nombre = nombre.replace(/(\.jpg)$/, `_${f.id.slice(0, 4)}$1`);
          archivos[nombre] = bytes;
          progreso(++hechas, total);
        }),
      );
    }
  }
  return zipSync(archivos, { level: 0 });
}
