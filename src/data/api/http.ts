import { Capacitor, CapacitorHttp } from '@capacitor/core';

/** No hay conexión o el servidor no responde (se puede reintentar más tarde). */
export class ErrorRed extends Error {
  constructor() {
    super('sin_conexion');
    this.name = 'ErrorRed';
  }
}

export interface RespuestaHttp {
  status: number;
  datos: unknown;
}

/**
 * Petición HTTP. En el móvil usa el cliente nativo de Capacitor (el WebView no puede llamar al punto de
 * conexión de tokens de Entra por CORS); en el navegador, fetch.
 * `formulario` se envía como application/x-www-form-urlencoded.
 */
export async function http(
  metodo: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  opciones: { cabeceras?: Record<string, string>; formulario?: Record<string, string>; json?: unknown; lecturaMs?: number } = {},
): Promise<RespuestaHttp> {
  const { cabeceras = {}, formulario, json, lecturaMs = 20000 } = opciones;
  const conTipo = formulario
    ? { ...cabeceras, 'Content-Type': 'application/x-www-form-urlencoded' }
    : json !== undefined
      ? { ...cabeceras, 'Content-Type': 'application/json' }
      : cabeceras;
  try {
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.request({
        url,
        method: metodo,
        headers: conTipo,
        data: formulario ?? json,
        responseType: 'json',
        connectTimeout: 15000,
        readTimeout: lecturaMs,
      });
      return { status: r.status, datos: r.data };
    }
    const r = await fetch(url, {
      method: metodo,
      headers: conTipo,
      body: formulario ? new URLSearchParams(formulario).toString() : json !== undefined ? JSON.stringify(json) : undefined,
      cache: 'no-store',
    });
    let datos: unknown = null;
    try {
      datos = await r.json();
    } catch {
      /* respuesta sin cuerpo JSON */
    }
    return { status: r.status, datos };
  } catch {
    throw new ErrorRed();
  }
}
