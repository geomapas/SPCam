import { loginConfigurado } from '@/data/auth/login';
import { apiArchivo, apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';

/** Seguimiento de técnicos: subida de tracks y posición (móvil) y lectura para la capa del mapa (web del gestor). */
export const seguimientoDisponible = loginConfigurado;

export interface CuerpoTrack {
  nombre: string;
  inicio: string;
  fin: string | null;
  distancia_m: number;
  gpx: string;
}
export interface CuerpoPosicion {
  lat: number;
  lon: number;
  t: number;
  precision_m?: number;
  grabando: boolean;
}
export interface TrackNube {
  id: string;
  tecnico_email: string;
  tecnico_nombre: string;
  nombre: string | null;
  inicio: string | null;
  fin: string | null;
  distancia_m: number | null;
  numero_puntos: number | null;
}
export interface PosicionNube {
  email: string;
  nombre: string;
  lat: number;
  lon: number;
  precision_m: number | null;
  t: number;
  grabando: boolean;
  recibida: string;
}

/** Sube un track cerrado. Lanza ErrorApi (400 = rechazado), ErrorRed, SinSesion o SinAcceso. */
export const subirTrack = (id: string, cuerpo: CuerpoTrack): Promise<unknown> => apiLlamar('PUT', `/tracks/${id}`, cuerpo, 120_000);

/** Envía la posición actual (no se reintenta: la siguiente la sustituye). */
export const enviarPosicion = (cuerpo: CuerpoPosicion): Promise<unknown> => apiLlamar('PUT', '/posicion', cuerpo, 20_000);

function traducir(e: unknown, que: string): Error {
  if (e instanceof SinSesion) return new Error('La sesión ha caducado. Vuelve a entrar.');
  if (e instanceof SinAcceso) return new Error(`No tienes acceso a ${que}.`);
  if (e instanceof ErrorRed) return new Error(`Sin conexión: no se pudo leer ${que}.`);
  if (e instanceof ErrorApi) return new Error(`El servidor no pudo darnos ${que} (${e.status}).`);
  return e instanceof Error ? e : new Error(String(e));
}

export async function listarTracksNube(): Promise<{ tracks: TrackNube[]; truncado: boolean }> {
  try {
    return await apiLlamar('GET', '/tracks', undefined, 60_000);
  } catch (e) {
    throw traducir(e, 'los recorridos');
  }
}

export async function gpxDeTrackNube(id: string): Promise<string> {
  try {
    return await (await apiArchivo(`/tracks/${id}/gpx`)).text();
  } catch (e) {
    throw traducir(e, 'el recorrido');
  }
}

export async function listarPosicionesNube(): Promise<PosicionNube[]> {
  try {
    return (await apiLlamar<{ posiciones: PosicionNube[] }>('GET', '/posiciones', undefined, 30_000)).posiciones;
  } catch (e) {
    throw traducir(e, 'las posiciones');
  }
}

/** Borra un recorrido de la nube (borrado lógico). */
export async function eliminarTrackNube(id: string): Promise<void> {
  try {
    await apiLlamar('DELETE', `/tracks/${id}`, undefined, 30_000);
  } catch (e) {
    throw traducir(e, 'el recorrido');
  }
}
