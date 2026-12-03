import { SinSesion, tokenAcceso, URL_API, borrarTokens } from '@/data/auth/entra';
import { ErrorRed, http } from './http';

/** El servidor no reconoce al usuario (no dado de alta o desactivado). */
export class SinAcceso extends Error {
  constructor() {
    super('sin_acceso');
    this.name = 'SinAcceso';
  }
}
export class ErrorApi extends Error {
  constructor(readonly status: number) {
    super(`error_api_${status}`);
    this.name = 'ErrorApi';
  }
}

/** GET a la API con el token de Entra. Lanza SinSesion, SinAcceso, ErrorRed o ErrorApi. */
export async function apiGet<T>(ruta: string): Promise<T> {
  const token = await tokenAcceso();
  const r = await http('GET', `${URL_API}${ruta}`, { cabeceras: { Authorization: `Bearer ${token}` } });
  if (r.status === 401) {
    await borrarTokens();
    throw new SinSesion();
  }
  if (r.status === 403) throw new SinAcceso();
  if (r.status < 200 || r.status >= 300) throw new ErrorApi(r.status);
  return r.datos as T;
}

export { ErrorRed, SinSesion };
