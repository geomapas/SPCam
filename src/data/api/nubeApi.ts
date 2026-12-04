import type { FeatureCollection } from 'geojson';
import type { CapaProyecto } from '@/domain/capas/proyecto';
import type { FichaNube, Nube } from '@/domain/capas/nube';
import { loginConfigurado } from '@/data/auth/entra';
import { apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';

interface FichaApi {
  id: string;
  nombre: string;
  color: string | null;
  opacidad: number | null;
  n_elementos: number | null;
  actualizada: string;
  mia: boolean;
}

/** Convierte cualquier fallo en un texto breve y genérico para el usuario (el detalle queda en el servidor). */
function traducir(e: unknown): Error {
  if (e instanceof ErrorRed) return new Error('Sin conexión con el servidor. Inténtalo con cobertura.');
  if (e instanceof SinSesion) return new Error('La sesión ha caducado. Cierra sesión y vuelve a entrar.');
  if (e instanceof SinAcceso) return new Error('No tienes permiso para hacer esto.');
  if (e instanceof ErrorApi && e.status === 404) return new Error('La capa no existe o no tienes acceso.');
  if (e instanceof ErrorApi && e.status === 413) return new Error('La capa es demasiado grande.');
  return new Error('El servidor no pudo completar la operación.');
}

async function conTraduccion<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    throw traducir(e);
  }
}

/** Capas del proyecto en la nube, a través de la API (SQL + Blob Storage). */
export const nubeApi: Nube = {
  disponible: loginConfigurado,

  subir: (capa: CapaProyecto, datos: FeatureCollection) =>
    conTraduccion(async () => {
      const r = await apiLlamar<{ actualizada: string }>('PUT', `/capas/${capa.id}`, {
        nombre: capa.nombre,
        color: capa.color,
        opacidad: capa.opacidad ?? null,
        datos,
      });
      return Date.parse(r.actualizada);
    }),

  listar: () =>
    conTraduccion(async () => {
      const r = await apiLlamar<{ capas: FichaApi[] }>('GET', '/capas');
      return r.capas.map(
        (c): FichaNube => ({
          id: c.id,
          nombre: c.nombre,
          nElementos: c.n_elementos ?? 0,
          color: c.color ?? '#e06c00',
          opacidad: c.opacidad ?? undefined,
          actualizada: Date.parse(c.actualizada),
          propia: c.mia,
        }),
      );
    }),

  descargar: (id: string) =>
    conTraduccion(async () => {
      const r = await apiLlamar<{ ficha: FichaApi; datos: FeatureCollection }>('GET', `/capas/${id}`);
      const capa: CapaProyecto = {
        id: r.ficha.id,
        nombre: r.ficha.nombre,
        color: r.ficha.color ?? '#e06c00',
        opacidad: r.ficha.opacidad ?? undefined,
        visible: true,
        creada: Date.now(),
        nElementos: r.ficha.n_elementos ?? r.datos.features.length,
        enPanel: true,
        propia: r.ficha.mia,
        sincronizadaEn: Date.parse(r.ficha.actualizada),
      };
      return { capa, datos: r.datos };
    }),

  compartirCon: (correos: string[], capa: CapaProyecto) =>
    conTraduccion(async () => {
      const r = await apiLlamar<{ compartidas: string[]; ya_compartidas: string[]; no_encontrados: string[] }>(
        'POST',
        `/capas/${capa.id}/compartir`,
        { correos },
      );
      return { compartidas: r.compartidas, yaCompartidas: r.ya_compartidas, noEncontrados: r.no_encontrados };
    }),
};
