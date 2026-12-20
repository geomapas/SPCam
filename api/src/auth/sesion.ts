import type { HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { buscarUsuario, type UsuarioActual } from '../domain/usuarios';
import { ErrorAutenticacion, validarCabecera } from './token';

type Manejador = (peticion: HttpRequest, contexto: InvocationContext, usuario: UsuarioActual) => Promise<HttpResponseInit>;

const CABECERAS = { 'Cache-Control': 'no-store' };

function error(status: number, codigo: string, extra: Record<string, string> = {}): HttpResponseInit {
  return { status, headers: { ...CABECERAS, ...extra }, jsonBody: { error: codigo } };
}

/**
 * Envuelve un endpoint para que SOLO responda a usuarios válidos (control de acceso en el servidor,
 * en cada petición). Si se indica un permiso, además exige que el rol del usuario lo tenga concedido.
 * Los errores al cliente son siempre genéricos; el detalle va al registro del servidor.
 */
export function protegida(permiso: string | readonly string[] | null, manejador: Manejador) {
  return async (peticion: HttpRequest, contexto: InvocationContext): Promise<HttpResponseInit> => {
    try {
      const candidatos = await validarCabecera(peticion.headers.get('authorization'));
      const usuario = await buscarUsuario(candidatos);
      if (!usuario) {
        contexto.warn(`Acceso denegado: usuario no dado de alta o inactivo (correos del token: ${candidatos.join(', ')})`);
        return error(403, 'prohibido');
      }
      const pedidos = permiso === null ? [] : typeof permiso === 'string' ? [permiso] : permiso;
      if (pedidos.length > 0 && !pedidos.some((x) => usuario.permisos.includes(x))) {
        contexto.warn(`Acceso denegado: ${usuario.email} sin permiso ${pedidos.join(' / ')}`);
        return error(403, 'prohibido');
      }
      contexto.log(`Acceso: ${usuario.email} ${peticion.method} ${new URL(peticion.url).pathname}`);
      return await manejador(peticion, contexto, usuario);
    } catch (e) {
      if (e instanceof ErrorAutenticacion) {
        contexto.warn(`Autenticación rechazada: ${e.message}`);
        return error(401, 'no_autorizado', { 'WWW-Authenticate': 'Bearer' });
      }
      contexto.error(e);
      return error(500, 'error_interno');
    }
  };
}
