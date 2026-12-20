import { leerBlob, subirBlob } from '../data/blobs';
import { consultar } from '../data/sql';
import { tabla } from '../data/tablas';
import { esUuid } from './registros';
import { tiene, type UsuarioActual } from './usuarios';

/**
 * Seguimiento de técnicos: los tracks cerrados (GPX en Storage + metadatos en SQL) y la última posición de cada técnico
 * (Table Storage, una fila por técnico que se sobrescribe, para no mantener despierta la base de datos).
 * Un técnico solo toca lo suyo; el gestor lo ve todo.
 */
/** Ve los recorridos de todos, o solo los suyos. */
const verTodos = (u: UsuarioActual): boolean => tiene(u, 'ver_recorridos_de_otros');

export const MAX_BYTES_TRACK = 12 * 1024 * 1024;
const MAX_PUNTOS = 300_000;
const MAX_LISTA = 5000;

const iso = (d: Date | null): string | null => (d ? new Date(d).toISOString() : null);

const fechaOk = (v: unknown): Date | null => {
  if (typeof v !== 'string') return null;
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return d.getUTCFullYear() >= 2020 && t <= Date.now() + 2 * 86_400_000 ? d : null;
};

/** El GPX lo genera la app: se comprueba que lo parece y que no trae entidades ni DOCTYPE (XML maligno). */
export function validarGpx(gpx: unknown): { ok: true; puntos: number } | { ok: false; motivo: string } {
  if (typeof gpx !== 'string' || gpx.length < 50 || gpx.length > MAX_BYTES_TRACK) return { ok: false, motivo: 'gpx: tamaño' };
  if (!/<gpx[\s>]/.test(gpx)) return { ok: false, motivo: 'gpx: no es un GPX' };
  if (/<!DOCTYPE|<!ENTITY/i.test(gpx)) return { ok: false, motivo: 'gpx: DOCTYPE no permitido' };
  const puntos = (gpx.match(/<trkpt[\s>]/g) ?? []).length;
  if (puntos < 1 || puntos > MAX_PUNTOS) return { ok: false, motivo: 'gpx: número de puntos' };
  return { ok: true, puntos };
}

export type ResultadoTrack = { tipo: 'ok'; puntos: number } | { tipo: 'invalido' } | { tipo: 'no_encontrado' };

/** Guarda (o vuelve a guardar) un track cerrado. Idempotente por UUID; solo el dueño puede reenviarlo. */
export async function guardarTrack(id: string, u: UsuarioActual, cuerpo: unknown, log: (m: string) => void): Promise<ResultadoTrack> {
  const o = cuerpo && typeof cuerpo === 'object' ? (cuerpo as Record<string, unknown>) : null;
  const v = validarGpx(o?.['gpx']);
  if (!o || !v.ok) {
    log(`Track rechazado (${u.email}): ${v.ok ? 'cuerpo' : v.motivo}`);
    return { tipo: 'invalido' };
  }
  const inicio = fechaOk(o['inicio']);
  const fin = o['fin'] === undefined || o['fin'] === null ? null : fechaOk(o['fin']);
  const nombre = typeof o['nombre'] === 'string' ? o['nombre'].slice(0, 200) : null;
  const dist = o['distancia_m'];
  const distancia = typeof dist === 'number' && Number.isFinite(dist) && dist >= 0 && dist < 1e7 ? Math.round(dist * 10) / 10 : null;
  if (!inicio || (o['fin'] !== undefined && o['fin'] !== null && !fin)) return { tipo: 'invalido' };

  const previo = await consultar<{ tecnico_email: string }>(`SELECT tecnico_email FROM dbo.tracks WHERE id_track = @id`, { id });
  if (previo[0] && previo[0].tecnico_email !== u.email) {
    log(`Track denegado: ${u.email} intenta reenviar un track de otro usuario`);
    return { tipo: 'no_encontrado' };
  }

  await subirBlob('tracks', `${id}.gpx`, Buffer.from(o['gpx'] as string, 'utf8'), 'application/gpx+xml');
  await consultar(
    `MERGE dbo.tracks AS t
     USING (SELECT CAST(@id AS uniqueidentifier) AS id) AS s ON t.id_track = s.id
     WHEN MATCHED THEN UPDATE SET nombre = @nombre, inicio = @inicio, fin = @fin, distancia_m = @dist, numero_puntos = @puntos,
                                  subido_en = SYSUTCDATETIME(), eliminado_en = NULL
     WHEN NOT MATCHED THEN INSERT (id_track, tecnico_email, nombre, ruta_almacenamiento, inicio, fin, distancia_m, numero_puntos)
          VALUES (s.id, @email, @nombre, @ruta, @inicio, @fin, @dist, @puntos);`,
    {
      id,
      email: u.email,
      nombre,
      ruta: `tracks/${id}.gpx`,
      inicio: inicio.toISOString().slice(0, -1),
      fin: fin ? fin.toISOString().slice(0, -1) : null,
      dist: distancia,
      puntos: v.puntos,
    },
  );
  return { tipo: 'ok', puntos: v.puntos };
}

export interface TrackListado {
  id: string;
  tecnico_email: string;
  tecnico_nombre: string;
  nombre: string | null;
  inicio: string | null;
  fin: string | null;
  distancia_m: number | null;
  numero_puntos: number;
}

/** Tracks visibles (los más recientes primero). El gestor ve todos; otro usuario, solo los suyos. */
export async function listarTracks(u: UsuarioActual): Promise<{ truncado: boolean; tracks: TrackListado[] }> {
  const filas = await consultar<{
    id_track: string;
    tecnico_email: string;
    tecnico_nombre: string | null;
    nombre: string | null;
    inicio: Date | null;
    fin: Date | null;
    distancia_m: number | string | null;
    numero_puntos: number;
  }>(
    `SELECT TOP (${MAX_LISTA + 1}) t.id_track, t.tecnico_email, un.nombre AS tecnico_nombre, t.nombre, t.inicio, t.fin, t.distancia_m, t.numero_puntos
       FROM dbo.tracks t LEFT JOIN dbo.usuarios un ON un.email = t.tecnico_email
      WHERE t.eliminado_en IS NULL AND (@todos = 1 OR t.tecnico_email = @email) ORDER BY t.inicio DESC`,
    { todos: verTodos(u), email: u.email },
  );
  return {
    truncado: filas.length > MAX_LISTA,
    tracks: filas.slice(0, MAX_LISTA).map((f) => ({
      id: f.id_track.toLowerCase(),
      tecnico_email: f.tecnico_email,
      tecnico_nombre: f.tecnico_nombre ?? f.tecnico_email,
      nombre: f.nombre,
      inicio: iso(f.inicio ? new Date(`${new Date(f.inicio).toISOString().slice(0, -1)}Z`) : null),
      fin: iso(f.fin ? new Date(`${new Date(f.fin).toISOString().slice(0, -1)}Z`) : null),
      distancia_m: f.distancia_m === null ? null : Number(f.distancia_m),
      numero_puntos: f.numero_puntos,
    })),
  };
}

/** El GPX de un track, o null si no existe o el usuario no puede verlo (se responde igual: 404). */
export async function gpxDeTrack(u: UsuarioActual, id: string): Promise<Buffer | null> {
  if (!esUuid(id)) return null;
  const f = await consultar<{ ruta_almacenamiento: string }>(
    `SELECT ruta_almacenamiento FROM dbo.tracks WHERE id_track = @id AND eliminado_en IS NULL AND (@todos = 1 OR tecnico_email = @email)`,
    { id, todos: verTodos(u), email: u.email },
  );
  const ruta = f[0]?.ruta_almacenamiento;
  if (!ruta) return null;
  try {
    return await leerBlob('tracks', ruta.replace(/^tracks\//, ''));
  } catch {
    return null;
  }
}

/**
 * Borrado lógico de un track (`eliminado_en`; el GPX se conserva en Storage, así se puede recuperar a mano con
 * `UPDATE dbo.tracks SET eliminado_en = NULL`). El gestor puede borrar cualquiera; otro usuario, solo los suyos.
 * Devuelve false si no existe, ya estaba borrado o no puede verlo.
 */
export async function eliminarTrack(u: UsuarioActual, id: string): Promise<boolean> {
  if (!esUuid(id)) return false;
  const f = await consultar<{ id_track: string }>(
    `UPDATE dbo.tracks SET eliminado_en = SYSUTCDATETIME()
     OUTPUT inserted.id_track
      WHERE id_track = @id AND eliminado_en IS NULL AND (@todos = 1 OR tecnico_email = @email)`,
    { id, todos: verTodos(u), email: u.email },
  );
  return f.length > 0;
}

const NOMBRE_TABLA = 'posiciones';
const clave = (email: string): string => Buffer.from(email.toLowerCase(), 'utf8').toString('base64url');

/** Guarda la última posición del propio técnico (una sola fila, se sobrescribe). */
export async function guardarPosicion(u: UsuarioActual, cuerpo: unknown): Promise<boolean> {
  const o = cuerpo && typeof cuerpo === 'object' ? (cuerpo as Record<string, unknown>) : null;
  const lat = o?.['lat'];
  const lon = o?.['lon'];
  const t = o?.['t'];
  const prec = o?.['precision_m'];
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return false;
  if (typeof t !== 'number' || !Number.isFinite(t) || t > Date.now() + 120_000 || t < Date.now() - 86_400_000) return false;
  const precision = typeof prec === 'number' && Number.isFinite(prec) && prec >= 0 && prec < 1e6 ? prec : null;
  await (
    await tabla(NOMBRE_TABLA)
  ).upsertEntity(
    {
      partitionKey: 'pos',
      rowKey: clave(u.email),
      email: u.email,
      lat,
      lon,
      precision_m: precision ?? undefined,
      t,
      grabando: o?.['grabando'] !== false,
      recibida: new Date().toISOString(),
    },
    'Replace',
  );
  return true;
}

export interface PosicionTecnico {
  email: string;
  nombre: string;
  lat: number;
  lon: number;
  precision_m: number | null;
  t: number;
  grabando: boolean;
  recibida: string;
}

/** Última posición de cada técnico (solo el gestor). */
export async function listarPosiciones(u: UsuarioActual): Promise<PosicionTecnico[] | null> {
  if (!tiene(u, 'ver_posiciones_otros')) return null;
  const nombres = new Map((await consultar<{ email: string; nombre: string }>(`SELECT email, nombre FROM dbo.usuarios`, {})).map((x) => [x.email.toLowerCase(), x.nombre]));
  const salida: PosicionTecnico[] = [];
  for await (const e of (await tabla(NOMBRE_TABLA)).listEntities({ queryOptions: { filter: "PartitionKey eq 'pos'" } })) {
    salida.push({
      email: String(e['email']),
      nombre: nombres.get(String(e['email']).toLowerCase()) ?? String(e['email']),
      lat: Number(e['lat']),
      lon: Number(e['lon']),
      precision_m: e['precision_m'] === undefined ? null : Number(e['precision_m']),
      t: Number(e['t']),
      grabando: e['grabando'] !== false,
      recibida: String(e['recibida']),
    });
  }
  return salida;
}
