import { loginConfigurado } from '@/data/auth/login';
import type { ControlNube } from '@/domain/controles/tipos';
import { ErrorEnvio } from '@/domain/formularios/gestor';
import type { DestinoControles } from '@/domain/controles/gestor';
import { apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';

/** Controles (polígonos) en la nube: GET/PUT/DELETE /api/controles. */
export const controlesDisponibles = loginConfigurado;

/** Para el móvil: envío idempotente por UUID. */
export const controlesApi: DestinoControles = {
  disponible: loginConfigurado,
  async guardar(id, cuerpo) {
    try {
      await apiLlamar('PUT', `/controles/${id}`, cuerpo, 60_000);
    } catch (e) {
      if (e instanceof ErrorRed) throw new ErrorEnvio('Sin conexión con el servidor.', true);
      if (e instanceof SinSesion) throw new ErrorEnvio('La sesión ha caducado. Cierra sesión y vuelve a entrar.', true);
      if (e instanceof SinAcceso) throw new ErrorEnvio('No tienes permiso para unir puntos.', false);
      if (e instanceof ErrorApi) {
        if (e.status >= 500 || e.status === 429 || e.status === 408) throw new ErrorEnvio('El servidor no respondió bien.', true);
        if (e.status === 409) throw new ErrorEnvio('Algún punto ya estaba en otro control.', false);
        if (e.status === 404) throw new ErrorEnvio('El servidor no encontró alguno de los puntos.', false);
      }
      throw new ErrorEnvio('El servidor no aceptó el control.', false);
    }
  },
  async borrar(id) {
    try {
      await apiLlamar('DELETE', `/controles/${id}`, undefined, 60_000);
    } catch (e) {
      if (e instanceof ErrorRed) throw new ErrorEnvio('Sin conexión con el servidor.', true);
      if (e instanceof SinSesion) throw new ErrorEnvio('La sesión ha caducado. Cierra sesión y vuelve a entrar.', true);
      if (e instanceof ErrorApi && e.status === 404) return; // ya no existe: hecho
      if (e instanceof ErrorApi && (e.status >= 500 || e.status === 429 || e.status === 408)) throw new ErrorEnvio('El servidor no respondió bien.', true);
      throw new ErrorEnvio('El servidor no permitió deshacer el control.', false);
    }
  },
};

/** Convierte cualquier fallo en un texto breve y genérico (el detalle queda en el servidor). */
function traducir(e: unknown, que: string): Error {
  if (e instanceof ErrorRed) return new Error('Sin conexión con el servidor.');
  if (e instanceof SinSesion) return new Error('La sesión ha caducado. Cierra sesión y vuelve a entrar.');
  if (e instanceof SinAcceso) return new Error(`No tienes permiso para ${que}.`);
  if (e instanceof ErrorApi && e.status === 409) return new Error('Algún punto ya está en otro control. Actualiza los datos e inténtalo de nuevo.');
  if (e instanceof ErrorApi && e.status === 404) return new Error('No se encontró el control o alguno de sus puntos.');
  return new Error(`No se pudo ${que}.`);
}

/** Para la web del gestor: lista de controles vigentes con su resumen (densidad por especie). */
export async function listarControles(): Promise<ControlNube[]> {
  try {
    return (await apiLlamar<{ controles: ControlNube[] }>('GET', '/controles', undefined, 60_000)).controles;
  } catch (e) {
    throw traducir(e, 'cargar los controles');
  }
}

/** Crea un control en la nube con los puntos dados (web: se hace en línea, sin cola). */
export async function crearControlNube(id: string, cuerpo: { nombre: string | null; observaciones?: string | null; geometria: unknown; registros: string[] }): Promise<void> {
  try {
    await apiLlamar('PUT', `/controles/${id}`, cuerpo, 60_000);
  } catch (e) {
    throw traducir(e, 'crear el control');
  }
}

/** Deshace un control (sus puntos quedan libres). */
export async function deshacerControlNube(id: string): Promise<void> {
  try {
    await apiLlamar('DELETE', `/controles/${id}`, undefined, 60_000);
  } catch (e) {
    if (e instanceof ErrorApi && e.status === 404) return;
    throw traducir(e, 'deshacer el control');
  }
}
