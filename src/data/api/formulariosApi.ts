import type { OrigenFormularios } from '@/domain/formularios/gestor';
import type { FormularioNube } from '@/domain/formularios/tipos';
import { loginConfigurado } from '@/data/auth/entra';
import { apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';

/** Convierte cualquier fallo en un texto breve y genérico para el usuario (el detalle queda en el servidor). */
function traducir(e: unknown): Error {
  if (e instanceof ErrorRed) return new Error('Sin conexión con el servidor. Inténtalo con cobertura.');
  if (e instanceof SinSesion) return new Error('La sesión ha caducado. Cierra sesión y vuelve a entrar.');
  if (e instanceof SinAcceso) return new Error('No tienes permiso para descargar formularios.');
  if (e instanceof ErrorApi) return new Error('El servidor no pudo entregar los formularios.');
  return new Error('No se pudieron descargar los formularios.');
}

/** Formularios asignados al usuario, a través de la API (GET /api/formularios). */
export const formulariosApi: OrigenFormularios = {
  disponible: loginConfigurado,
  async descargar() {
    try {
      const r = await apiLlamar<{ formularios: FormularioNube[] }>('GET', '/formularios');
      return r.formularios;
    } catch (e) {
      throw traducir(e);
    }
  },
};
