import { randomUUID } from 'node:crypto';
import { consultar } from '../data/sql';
import { leerBlob, subirBlob } from '../data/blobs';

/** Tamaño máximo de una capa subida (bytes). */
export const MAX_BYTES_CAPA = 20 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLOR = /^#[0-9a-f]{6}$/i;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const esUuid = (v: string | undefined): v is string => typeof v === 'string' && UUID.test(v);

export interface EntradaCapa {
  nombre: string;
  color: string;
  opacidad: number | null;
  datos: { type: 'FeatureCollection'; features: unknown[] };
}

/** Valida el cuerpo de una subida. Devuelve la entrada limpia o null si algo no cuadra. */
export function validarEntradaCapa(cuerpo: unknown): EntradaCapa | null {
  if (typeof cuerpo !== 'object' || cuerpo === null) return null;
  const c = cuerpo as Record<string, unknown>;
  const nombre = typeof c['nombre'] === 'string' ? c['nombre'].trim() : '';
  if (nombre.length < 1 || nombre.length > 200) return null;
  const color = typeof c['color'] === 'string' && COLOR.test(c['color']) ? c['color'].toLowerCase() : null;
  if (!color) return null;
  let opacidad: number | null = null;
  if (c['opacidad'] !== undefined && c['opacidad'] !== null) {
    if (typeof c['opacidad'] !== 'number' || !(c['opacidad'] >= 0 && c['opacidad'] <= 1)) return null;
    opacidad = Math.round(c['opacidad'] * 100) / 100;
  }
  const d = c['datos'] as { type?: unknown; features?: unknown } | undefined;
  if (!d || d.type !== 'FeatureCollection' || !Array.isArray(d.features)) return null;
  return { nombre, color, opacidad, datos: { type: 'FeatureCollection', features: d.features } };
}

/** Correos válidos, en minúsculas, sin repetir (máximo 50). */
export function limpiarCorreos(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  const lista = valor
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().toLowerCase())
    .filter((v) => v.length <= 320 && CORREO.test(v));
  return [...new Set(lista)].slice(0, 50);
}

export interface FichaCapa {
  id: string;
  nombre: string;
  color: string | null;
  opacidad: number | null;
  n_elementos: number | null;
  actualizada: string;
  propietario: string | null;
  mia: boolean;
}

interface FilaCapa {
  id_capa: string;
  nombre: string;
  color: string | null;
  opacidad: number | null;
  numero_elementos: number | null;
  actualizado_en: Date;
  propietario_email: string | null;
  ruta_almacenamiento: string;
}

const aFicha = (f: FilaCapa, email: string): FichaCapa => ({
  id: f.id_capa.toLowerCase(),
  nombre: f.nombre,
  color: f.color,
  opacidad: f.opacidad === null ? null : Number(f.opacidad),
  n_elementos: f.numero_elementos,
  actualizada: new Date(f.actualizado_en).toISOString(),
  propietario: f.propietario_email,
  mia: f.propietario_email === email,
});

/** Capas del proyecto del usuario. Compartir da una COPIA que pasa a ser del destinatario, así que solo hay propias. */
export async function listarCapas(email: string): Promise<FichaCapa[]> {
  const filas = await consultar<FilaCapa>(
    `SELECT c.id_capa, c.nombre, c.color, c.opacidad, c.numero_elementos, c.actualizado_en, c.propietario_email, c.ruta_almacenamiento
       FROM dbo.capas c
      WHERE c.tipo_codigo = N'PROYECTO' AND c.eliminado_en IS NULL AND c.propietario_email = @email
      ORDER BY c.nombre`,
    { email },
  );
  return filas.map((f) => aFicha(f, email));
}

async function capaVisible(id: string, email: string): Promise<FilaCapa | null> {
  const filas = await consultar<FilaCapa>(
    `SELECT c.id_capa, c.nombre, c.color, c.opacidad, c.numero_elementos, c.actualizado_en, c.propietario_email, c.ruta_almacenamiento
       FROM dbo.capas c
      WHERE c.id_capa = @id AND c.tipo_codigo = N'PROYECTO' AND c.eliminado_en IS NULL
        AND c.propietario_email = @email`,
    { id, email },
  );
  return filas[0] ?? null;
}

export async function leerCapa(id: string, email: string): Promise<{ ficha: FichaCapa; datos: unknown } | null> {
  const fila = await capaVisible(id, email);
  if (!fila) return null;
  const datos = JSON.parse((await leerBlob('capas', fila.ruta_almacenamiento)).toString('utf8')) as unknown;
  return { ficha: aFicha(fila, email), datos };
}

/** Crea o actualiza una capa del propietario. Devuelve la hora del servidor (ISO) o null si el id existe y es de otro usuario. */
export async function guardarCapa(id: string, email: string, e: EntradaCapa): Promise<string | null> {
  const previa = await consultar<{ propietario_email: string | null; tipo_codigo: string }>(
    `SELECT propietario_email, tipo_codigo FROM dbo.capas WHERE id_capa = @id`,
    { id },
  );
  const p = previa[0];
  if (p && (p.tipo_codigo !== 'PROYECTO' || p.propietario_email !== email)) return null;

  const ruta = `proyecto/${id}.geojson`;
  const cuerpo = Buffer.from(JSON.stringify(e.datos), 'utf8');
  await subirBlob('capas', ruta, cuerpo, 'application/geo+json');

  const parametros = {
    id,
    email,
    nombre: e.nombre,
    color: e.color,
    opacidad: e.opacidad,
    n: e.datos.features.length,
    bytes: cuerpo.length,
    ruta,
  };
  if (p) {
    await consultar(
      `UPDATE dbo.capas SET nombre = @nombre, color = @color, opacidad = @opacidad, numero_elementos = @n,
              tamano_bytes = @bytes, actualizado_en = SYSUTCDATETIME(), eliminado_en = NULL
        WHERE id_capa = @id AND propietario_email = @email`,
      parametros,
    );
  } else {
    await consultar(
      `INSERT INTO dbo.capas (id_capa, tipo_codigo, nombre, formato_codigo, ruta_almacenamiento, propietario_email, color, opacidad, numero_elementos, tamano_bytes)
       VALUES (@id, N'PROYECTO', @nombre, N'GEOJSON', @ruta, @email, @color, @opacidad, @n, @bytes)`,
      parametros,
    );
  }
  const hora = await consultar<{ actualizado_en: Date }>(`SELECT actualizado_en FROM dbo.capas WHERE id_capa = @id`, { id });
  return new Date(hora[0]?.actualizado_en ?? Date.now()).toISOString();
}

export interface ResultadoCompartir {
  compartidas: string[];
  ya_compartidas: string[];
  no_encontrados: string[];
}

/**
 * Comparte una capa PROPIA dando una COPIA a cada destinatario dado de alta: la copia es suya (otro id, otro
 * archivo) y no depende de la original, así que si el creador la elimina el otro usuario la conserva.
 * `capas_compartidas` queda como registro de a quién se le dio (para no duplicar copias).
 * null = la capa no existe o no es del usuario.
 */
export async function compartirCapa(id: string, email: string, correos: string[]): Promise<ResultadoCompartir | null> {
  const origen = await consultar<FilaCapa & { color: string | null; tamano_bytes: number | null }>(
    `SELECT id_capa, nombre, color, opacidad, numero_elementos, tamano_bytes, ruta_almacenamiento, actualizado_en, propietario_email
       FROM dbo.capas WHERE id_capa = @id AND propietario_email = @email AND tipo_codigo = N'PROYECTO' AND eliminado_en IS NULL`,
    { id, email },
  );
  const o = origen[0];
  if (!o) return null;

  const resultado: ResultadoCompartir = { compartidas: [], ya_compartidas: [], no_encontrados: [] };
  let contenido: Buffer | null = null;
  for (const c of correos) {
    if (c === email) continue;
    const existe = await consultar<{ email: string }>(
      `SELECT email FROM dbo.usuarios WHERE email = @c AND activo = 1 AND eliminado_en IS NULL`,
      { c },
    );
    if (existe.length === 0) {
      resultado.no_encontrados.push(c);
      continue;
    }
    const previa = await consultar<{ email: string }>(
      `SELECT email FROM dbo.capas_compartidas WHERE id_capa = @id AND email = @c`,
      { id, c },
    );
    if (previa.length > 0) {
      resultado.ya_compartidas.push(c);
      continue;
    }
    contenido ??= await leerBlob('capas', o.ruta_almacenamiento);
    const nuevoId = randomUUID();
    const ruta = `proyecto/${nuevoId}.geojson`;
    await subirBlob('capas', ruta, contenido, 'application/geo+json');
    await consultar(
      `INSERT INTO dbo.capas (id_capa, tipo_codigo, nombre, formato_codigo, ruta_almacenamiento, propietario_email, color, opacidad, numero_elementos, tamano_bytes)
       VALUES (@nuevo, N'PROYECTO', @nombre, N'GEOJSON', @ruta, @c, @color, @opacidad, @n, @bytes);
       INSERT INTO dbo.capas_compartidas (id_capa, email) VALUES (@id, @c);`,
      { nuevo: nuevoId, nombre: o.nombre, ruta, c, color: o.color, opacidad: o.opacidad === null ? null : Number(o.opacidad), n: o.numero_elementos, bytes: o.tamano_bytes ?? contenido.length, id },
    );
    resultado.compartidas.push(c);
  }
  return resultado;
}
