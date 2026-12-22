import { loginConfigurado } from '@/data/auth/login';
import type { CuerpoRegistro } from '@/domain/formularios/envio';
import { ErrorEnvio, type DestinoRegistros } from '@/domain/formularios/gestor';
import { apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';
import { listarRegistros } from './lecturaApi';

/** Envío de una ficha completa (respuestas y fotos) a la API: PUT /api/registros/{id}. Idempotente por UUID. */
export const registrosApi: DestinoRegistros = {
  disponible: loginConfigurado,
  async borrar(id: string) {
    try {
      await apiLlamar('DELETE', `/registros/${id}`);
    } catch (e) {
      if (e instanceof ErrorRed) throw new ErrorEnvio('Sin conexión con el servidor.', true);
      if (e instanceof SinSesion) throw new ErrorEnvio('La sesión ha caducado. Cierra sesión y vuelve a entrar.', true);
      if (e instanceof ErrorApi && e.status === 404) return; // ya no existe en la nube: hecho
      if (e instanceof ErrorApi && (e.status >= 500 || e.status === 429 || e.status === 408)) throw new ErrorEnvio('El servidor no respondió bien.', true);
      throw new ErrorEnvio('El servidor no permitió borrar la ficha.', false);
    }
  },
  /** Estado en la nube de mis fichas de los últimos 7 días (lo que el servidor deja ver a un técnico). */
  async estados() {
    const d = new Date(Date.now() - 7 * 86_400_000);
    const desde = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const r = await listarRegistros(desde);
    return new Map(r.registros.map((x) => [x.id, x.estado] as const));
  },
  async enviar(id: string, cuerpo: CuerpoRegistro) {
    try {
      // Con fotos el cuerpo es grande y la base gratuita puede tardar en despertar: se espera hasta 2 minutos la respuesta.
      await apiLlamar('PUT', `/registros/${id}`, cuerpo, 120_000);
    } catch (e) {
      if (e instanceof ErrorRed) throw new ErrorEnvio('Sin conexión con el servidor.', true);
      if (e instanceof SinSesion) throw new ErrorEnvio('La sesión ha caducado. Cierra sesión y vuelve a entrar.', true);
      if (e instanceof SinAcceso) throw new ErrorEnvio('Esta ficha ya está validada por un gestor y no se puede modificar.', false);
      if (e instanceof ErrorApi) {
        // 5xx y 429: es del servidor o de la carga, se reintenta. El resto (400/404/409…): la ficha no se aceptará tal cual.
        const reintentable = e.status >= 500 || e.status === 429 || e.status === 408;
        throw new ErrorEnvio(reintentable ? 'El servidor no respondió bien.' : 'El servidor no aceptó la ficha.', reintentable);
      }
      throw new ErrorEnvio('No se pudo enviar la ficha.', true);
    }
  },
};
