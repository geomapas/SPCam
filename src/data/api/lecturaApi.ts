import { loginConfigurado } from '@/data/auth/login';
import type { RespuestaNube } from '@/domain/formularios/detalle';
import type { EntradaHistorial } from '@/domain/formularios/historial';
import type { DefinicionFormulario } from '@/domain/formularios/tipos';
import { apiArchivo, apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';

/** Lectura de registros para la web del gestor (GET /api/registros…). El gestor ve todos; otro usuario, solo los suyos. */

export interface ResumenRegistro {
  id: string;
  id_formulario: string;
  version: number;
  nombre_punto: string | null;
  tecnico_email: string;
  /** Nombre del técnico (lo que se enseña en la interfaz; el correo solo identifica) */
  tecnico_nombre: string;
  fecha_hora: string;
  lat: number | null;
  lon: number | null;
  estado: 'BORRADOR' | 'COMPLETO' | 'VALIDADO';
  enviado_en: string | null;
  fotos: number;
  animales_total: number | null;
  densidad_ind_m2: number | null;
  /** Grupos observados (códigos): SALTAMONTES, AVES, REPTILES… */
  grupos: string[];
  /** Especies detectadas (para filtrar): `clave` = «pregunta:código»; estadio y densidad solo en saltamontes. */
  filas: FilaEspecie[];
}

export interface FilaEspecie {
  clave: string;
  estadio: string | null;
  densidad: number | null;
}

/** Etiquetas de las opciones de filtro (sacadas de las definiciones de formulario). */
export interface OpcionesFiltro {
  especies: Array<{ clave: string; etiqueta: string; grupo: string }>;
  estadios: Array<{ codigo: string; etiqueta: string }>;
}

export interface FotoNube {
  id: string;
  pregunta: string | null;
  fila: number | null;
  fecha_hora: string | null;
  lat: number | null;
  lon: number | null;
  orientacion_grados: number | null;
  /** Nº de foto dentro de la ficha (null en las antiguas). */
  numero: number | null;
}

export interface DetalleNube {
  registro: Omit<ResumenRegistro, 'fotos' | 'animales_total' | 'densidad_ind_m2' | 'grupos' | 'filas'> & {
    altitud_m: number | null;
    precision_m: number | null;
    modificado_en: string;
  };
  respuestas: RespuestaNube[];
  fotos: FotoNube[];
  /** null si la versión del formulario ya no está en la base de datos. */
  definicion: DefinicionFormulario | null;
}

/** Convierte cualquier fallo en un texto breve y genérico (el detalle queda en el servidor). */
function traducir(e: unknown, que: string): Error {
  if (e instanceof ErrorRed) return new Error('Sin conexión con el servidor.');
  if (e instanceof SinSesion) return new Error('La sesión ha caducado. Cierra sesión y vuelve a entrar.');
  if (e instanceof SinAcceso) return new Error(`No tienes permiso para ver ${que}.`);
  if (e instanceof ErrorApi && e.status === 404) return new Error(`No se encontró ${que}.`);
  return new Error(`No se pudo cargar ${que}.`);
}

export const lecturaDisponible = loginConfigurado;

/**
 * `desde` = día local AAAA-MM-DD: solo se piden los registros de ese día (00:00 local) en adelante; '' o sin valor, todos.
 * Una API anterior a este cambio ignora el parámetro y devuelve todo (la web filtra igualmente por fecha).
 */
export async function listarRegistros(desde = ''): Promise<{ registros: ResumenRegistro[]; truncado: boolean; opciones: OpcionesFiltro }> {
  try {
    const ruta = desde ? `/registros?desde=${encodeURIComponent(new Date(`${desde}T00:00:00`).toISOString())}` : '/registros';
    const r = await apiLlamar<{ registros: ResumenRegistro[]; truncado: boolean; opciones?: OpcionesFiltro }>('GET', ruta, undefined, 60_000);
    // Una API anterior a la 0.10.0 no manda estos datos: sin ellos, los filtros de especie simplemente no salen
    return { ...r, registros: r.registros.map((x) => ({ ...x, filas: x.filas ?? [] })), opciones: r.opciones ?? { especies: [], estadios: [] } };
  } catch (e) {
    throw traducir(e, 'los registros');
  }
}

/** Valida (COMPLETO → VALIDADO) o reabre (VALIDADO → COMPLETO) varios registros. Devuelve cuántos cambió. Solo el gestor. */
export async function cambiarEstadoRegistros(ids: string[], estado: 'VALIDADO' | 'COMPLETO'): Promise<number> {
  try {
    return (await apiLlamar<{ actualizados: number }>('POST', '/registros/estado', { ids, estado }, 60_000)).actualizados;
  } catch (e) {
    if (e instanceof SinAcceso) throw new Error('Solo un gestor puede validar registros.');
    if (e instanceof ErrorRed) throw new Error('Sin conexión con el servidor.');
    throw new Error('No se pudo cambiar el estado.');
  }
}

/** Borra un registro de la nube (borrado lógico). Lo puede hacer el gestor o el técnico que lo creó. */
export async function borrarRegistroNube(id: string): Promise<void> {
  try {
    await apiLlamar<unknown>('DELETE', `/registros/${id}`, undefined, 60_000);
  } catch (e) {
    if (e instanceof ErrorApi && e.status === 404) return; // ya no estaba
    throw new Error('No se pudo borrar el registro.');
  }
}

export async function detalleRegistro(id: string): Promise<DetalleNube> {
  try {
    return await apiLlamar<DetalleNube>('GET', `/registros/${id}`, undefined, 60_000);
  } catch (e) {
    throw traducir(e, 'el registro');
  }
}

export async function archivoFoto(idRegistro: string, idFoto: string): Promise<Blob> {
  try {
    return await apiArchivo(`/registros/${idRegistro}/fotos/${idFoto}`);
  } catch (e) {
    throw traducir(e, 'la foto');
  }
}

/** Histórico de cambios de un registro (solo el gestor): lo más reciente primero. */
export async function historialNube(id: string): Promise<EntradaHistorial[]> {
  try {
    return (await apiLlamar<{ entradas: EntradaHistorial[] }>('GET', `/registros/${id}/historial`, undefined, 60_000)).entradas;
  } catch (e) {
    if (e instanceof SinAcceso) throw new Error('Solo un gestor puede ver el historial.');
    throw traducir(e, 'el historial');
  }
}

/** Vuelve a como estaba el registro antes del cambio `n` del histórico. */
export async function restaurarNube(id: string, n: number): Promise<void> {
  try {
    await apiLlamar<unknown>('POST', `/registros/${id}/restaurar`, { n }, 60_000);
  } catch (e) {
    if (e instanceof SinAcceso) throw new Error('Solo un gestor puede restaurar versiones.');
    if (e instanceof ErrorRed) throw new Error('Sin conexión con el servidor.');
    throw new Error('No se pudo restaurar esa versión.');
  }
}
