import { SinSesion, tokenAcceso, URL_API, borrarTokens } from '@/data/auth/login';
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

/** Llamada a la API con el token de Entra. Lanza SinSesion, SinAcceso, ErrorRed o ErrorApi. */
export async function apiLlamar<T>(metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', ruta: string, json?: unknown, lecturaMs?: number): Promise<T> {
  const token = await tokenAcceso();
  const r = await http(metodo, `${URL_API}${ruta}`, { cabeceras: { Authorization: `Bearer ${token}` }, json, lecturaMs });
  if (r.status === 401) {
    await borrarTokens();
    throw new SinSesion();
  }
  if (r.status === 403) throw new SinAcceso();
  if (r.status < 200 || r.status >= 300) throw new ErrorApi(r.status);
  return r.datos as T;
}

/** GET de un archivo (p. ej. una foto) con el token de Entra. Solo en el navegador (la web del gestor): usa fetch. */
export async function apiArchivo(ruta: string): Promise<Blob> {
  const token = await tokenAcceso();
  let r: Response;
  try {
    r = await fetch(`${URL_API}${ruta}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new ErrorRed();
  }
  if (r.status === 401) {
    await borrarTokens();
    throw new SinSesion();
  }
  if (r.status === 403) throw new SinAcceso();
  if (!r.ok) throw new ErrorApi(r.status);
  return r.blob();
}

export const apiGet = <T>(ruta: string): Promise<T> => apiLlamar<T>('GET', ruta);

export { ErrorRed, SinSesion };
