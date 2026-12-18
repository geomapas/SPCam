import type { FeatureCollection } from 'geojson';
import type { CapaProyecto } from '@/domain/capas/proyecto';
import { CapaEliminadaEnNube, type CambiosFichaNube, type FichaNube, type Nube, type ResultadoSubida } from '@/domain/capas/nube';
import { loginConfigurado } from '@/data/auth/login';
import { apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';

interface FichaApi {
  id: string;
  nombre: string;
  color: string | null;
  opacidad: number | null;
  n_elementos: number | null;
  actualizada: string;
  mia: boolean;
  /** Las cuatro siguientes no existen en una API anterior a la 0.18.0: se toman los valores de siempre. */
  en_panel?: boolean;
  visible?: boolean;
  orden?: number | null;
  version_datos?: number;
}

interface RespuestaGuardado {
  actualizada: string;
  version_datos?: number;
}
const resultado = (r: RespuestaGuardado): ResultadoSubida => ({ hora: Date.parse(r.actualizada), versionDatos: r.version_datos ?? 1 });

/** Convierte cualquier fallo en un texto breve y genérico para el usuario (el detalle queda en el servidor). */
function traducir(e: unknown): Error {
  if (e instanceof CapaEliminadaEnNube) return e; // la sincronización la distingue: el dispositivo debe soltar la capa
  if (e instanceof ErrorRed) return new Error('Sin conexión con el servidor. Inténtalo con cobertura.');
  if (e instanceof SinSesion) return new Error('La sesión ha caducado. Cierra sesión y vuelve a entrar.');
  if (e instanceof SinAcceso) return new Error('No tienes permiso para hacer esto.');
  if (e instanceof ErrorApi && e.status === 410) return new CapaEliminadaEnNube();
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
      const r = await apiLlamar<RespuestaGuardado>('PUT', `/capas/${capa.id}`, {
        nombre: capa.nombre,
        color: capa.color,
        opacidad: capa.opacidad ?? null,
        visible: capa.visible,
        en_panel: capa.enPanel !== false,
        orden: capa.orden ?? null,
        datos,
      });
      return resultado(r);
    }),

  cambiarFicha: (id: string, c: CambiosFichaNube) =>
    conTraduccion(async () => {
      const cuerpo: Record<string, unknown> = {};
      if (c.nombre !== undefined) cuerpo['nombre'] = c.nombre;
      if (c.color !== undefined) cuerpo['color'] = c.color;
      if (c.opacidad !== undefined) cuerpo['opacidad'] = c.opacidad;
      if (c.visible !== undefined) cuerpo['visible'] = c.visible;
      if (c.enPanel !== undefined) cuerpo['en_panel'] = c.enPanel;
      if (c.orden !== undefined) cuerpo['orden'] = c.orden;
      return resultado(await apiLlamar<RespuestaGuardado>('POST', `/capas/${id}/ficha`, cuerpo));
    }),

  eliminar: (id: string) =>
    conTraduccion(async () => {
      await apiLlamar<unknown>('DELETE', `/capas/${id}`);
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
          enPanel: c.en_panel ?? true,
          visible: c.visible ?? true,
          orden: c.orden ?? null,
          versionDatos: c.version_datos ?? 1,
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
        visible: r.ficha.visible ?? true,
        creada: Date.now(),
        nElementos: r.ficha.n_elementos ?? r.datos.features.length,
        enPanel: r.ficha.en_panel ?? true,
        orden: r.ficha.orden ?? undefined,
        propia: r.ficha.mia,
        sincronizadaEn: Date.parse(r.ficha.actualizada),
        versionDatos: r.ficha.version_datos ?? 1,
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
