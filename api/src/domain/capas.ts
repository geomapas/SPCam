import { randomUUID } from 'node:crypto';
import { consultar } from '../data/sql';
import { borrarBlob, leerBlob, subirBlob } from '../data/blobs';

/** Tamaño máximo de una capa subida (bytes). */
export const MAX_BYTES_CAPA = 20 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLOR = /^#[0-9a-f]{6}$/i;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const esUuid = (v: string | undefined): v is string => typeof v === 'string' && UUID.test(v);

/** Estado de la capa para el usuario (igual en web y móvil). Todos opcionales: lo que no llega no se cambia. */
export interface EstadoCapa {
  visible?: boolean;
  en_panel?: boolean;
  /** Posición en el panel (menor = más arriba). null = sin ordenar. */
  orden?: number | null;
}

export interface EntradaCapa extends EstadoCapa {
  nombre: string;
  color: string;
  opacidad: number | null;
  datos: { type: 'FeatureCollection'; features: unknown[] };
}

/** Cambio parcial de la ficha o del estado, sin geometrías (PATCH). Al menos un campo. */
export interface CambiosFichaCapa extends EstadoCapa {
  nombre?: string;
  color?: string;
  opacidad?: number | null;
}

/** Lee visible, en_panel y orden de un cuerpo. undefined = algún valor no es válido. */
function leerEstado(c: Record<string, unknown>): EstadoCapa | undefined {
  const e: EstadoCapa = {};
  if (c['visible'] !== undefined) {
    if (typeof c['visible'] !== 'boolean') return undefined;
    e.visible = c['visible'];
  }
  if (c['en_panel'] !== undefined) {
    if (typeof c['en_panel'] !== 'boolean') return undefined;
    e.en_panel = c['en_panel'];
  }
  if (c['orden'] !== undefined) {
    if (c['orden'] !== null && !(typeof c['orden'] === 'number' && Number.isInteger(c['orden']) && Math.abs(c['orden']) <= 100000)) return undefined;
    e.orden = c['orden'] as number | null;
  }
  return e;
}

/** Valida el cuerpo de un PATCH. null = algo no cuadra o no cambia nada. */
export function validarCambiosCapa(cuerpo: unknown): CambiosFichaCapa | null {
  if (typeof cuerpo !== 'object' || cuerpo === null) return null;
  const c = cuerpo as Record<string, unknown>;
  const estado = leerEstado(c);
  if (!estado) return null;
  const r: CambiosFichaCapa = { ...estado };
  if (c['nombre'] !== undefined) {
    const n = typeof c['nombre'] === 'string' ? c['nombre'].trim() : '';
    if (n.length < 1 || n.length > 200) return null;
    r.nombre = n;
  }
  if (c['color'] !== undefined) {
    if (typeof c['color'] !== 'string' || !COLOR.test(c['color'])) return null;
    r.color = c['color'].toLowerCase();
  }
  if (c['opacidad'] !== undefined) {
    if (c['opacidad'] === null) r.opacidad = null;
    else if (typeof c['opacidad'] === 'number' && c['opacidad'] >= 0 && c['opacidad'] <= 1) r.opacidad = Math.round(c['opacidad'] * 100) / 100;
    else return null;
  }
  return Object.keys(r).length > 0 ? r : null;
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
  const estado = leerEstado(c);
  if (!estado) return null;
  return { ...estado, nombre, color, opacidad, datos: { type: 'FeatureCollection', features: d.features } };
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
  en_panel: boolean;
  visible: boolean;
  orden: number | null;
  version_datos: number;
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
  en_panel: boolean;
  visible: boolean;
  orden: number | null;
  version_datos: number;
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
  en_panel: Boolean(f.en_panel),
  visible: Boolean(f.visible),
  orden: f.orden,
  version_datos: f.version_datos,
});

/** Capas del proyecto del usuario. Compartir da una COPIA que pasa a ser del destinatario, así que solo hay propias. */
export async function listarCapas(email: string): Promise<FichaCapa[]> {
  const filas = await consultar<FilaCapa>(
    `SELECT c.id_capa, c.nombre, c.color, c.opacidad, c.numero_elementos, c.actualizado_en, c.propietario_email, c.ruta_almacenamiento, c.en_panel, c.visible, c.orden, c.version_datos
       FROM dbo.capas c
      WHERE c.tipo_codigo = N'PROYECTO' AND c.eliminado_en IS NULL AND c.propietario_email = @email
      ORDER BY c.orden, c.nombre`,
    { email },
  );
  return filas.map((f) => aFicha(f, email));
}

async function capaVisible(id: string, email: string): Promise<FilaCapa | null> {
  const filas = await consultar<FilaCapa>(
    `SELECT c.id_capa, c.nombre, c.color, c.opacidad, c.numero_elementos, c.actualizado_en, c.propietario_email, c.ruta_almacenamiento, c.en_panel, c.visible, c.orden, c.version_datos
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

/** Resultado de subir o cambiar una capa: la hora del servidor (ISO) y la versión de sus geometrías. */
export interface ResultadoGuardado {
  actualizada: string;
  version_datos: number;
}

/** 'no_encontrada' = no existe o es de otro usuario; 'eliminada' = el propietario la eliminó definitivamente. */
export type FalloCapa = 'no_encontrada' | 'eliminada';

const bit = (v: boolean | undefined): number | null => (v === undefined ? null : v ? 1 : 0);

/**
 * Crea o actualiza una capa del propietario CON sus geometrías (sube la versión de los datos). visible, en_panel y orden solo se
 * cambian si llegan. Una capa eliminada definitivamente no se resucita: devuelve 'eliminada'.
 */
export async function guardarCapa(id: string, email: string, e: EntradaCapa): Promise<ResultadoGuardado | FalloCapa> {
  const previa = await consultar<{ propietario_email: string | null; tipo_codigo: string; eliminado_en: Date | null }>(
    `SELECT propietario_email, tipo_codigo, eliminado_en FROM dbo.capas WHERE id_capa = @id`,
    { id },
  );
  const p = previa[0];
  if (p && (p.tipo_codigo !== 'PROYECTO' || p.propietario_email !== email)) return 'no_encontrada';
  if (p?.eliminado_en) return 'eliminada';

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
    visible: bit(e.visible),
    panel: bit(e.en_panel),
    ordenDado: e.orden === undefined ? 0 : 1,
    orden: e.orden ?? null,
  };
  if (p) {
    await consultar(
      `UPDATE dbo.capas SET nombre = @nombre, color = @color, opacidad = @opacidad, numero_elementos = @n,
              tamano_bytes = @bytes, actualizado_en = SYSUTCDATETIME(), version_datos = version_datos + 1,
              visible = COALESCE(@visible, visible), en_panel = COALESCE(@panel, en_panel),
              orden = CASE WHEN @ordenDado = 1 THEN @orden ELSE orden END
        WHERE id_capa = @id AND propietario_email = @email`,
      parametros,
    );
  } else {
    await consultar(
      `INSERT INTO dbo.capas (id_capa, tipo_codigo, nombre, formato_codigo, ruta_almacenamiento, propietario_email, color, opacidad, numero_elementos, tamano_bytes, visible, en_panel, orden)
       VALUES (@id, N'PROYECTO', @nombre, N'GEOJSON', @ruta, @email, @color, @opacidad, @n, @bytes, COALESCE(@visible, 1), COALESCE(@panel, 1), @orden)`,
      parametros,
    );
  }
  const hora = await consultar<{ actualizado_en: Date; version_datos: number }>(
    `SELECT actualizado_en, version_datos FROM dbo.capas WHERE id_capa = @id`,
    { id },
  );
  return { actualizada: new Date(hora[0]?.actualizado_en ?? Date.now()).toISOString(), version_datos: hora[0]?.version_datos ?? 1 };
}

/** Cambia solo la ficha o el estado de una capa propia (sin geometrías: ligero). Para visible, en_panel, orden, nombre, color, opacidad. */
export async function cambiarFichaCapa(id: string, email: string, c: CambiosFichaCapa): Promise<ResultadoGuardado | FalloCapa> {
  const previa = await consultar<{ eliminado_en: Date | null }>(
    `SELECT eliminado_en FROM dbo.capas WHERE id_capa = @id AND propietario_email = @email AND tipo_codigo = N'PROYECTO'`,
    { id, email },
  );
  if (!previa[0]) return 'no_encontrada';
  if (previa[0].eliminado_en) return 'eliminada';
  await consultar(
    `UPDATE dbo.capas SET
            nombre = COALESCE(@nombre, nombre), color = COALESCE(@color, color),
            opacidad = CASE WHEN @opacidadDada = 1 THEN @opacidad ELSE opacidad END,
            visible = COALESCE(@visible, visible), en_panel = COALESCE(@panel, en_panel),
            orden = CASE WHEN @ordenDado = 1 THEN @orden ELSE orden END,
            actualizado_en = SYSUTCDATETIME()
      WHERE id_capa = @id AND propietario_email = @email AND tipo_codigo = N'PROYECTO' AND eliminado_en IS NULL`,
    {
      id,
      email,
      nombre: c.nombre ?? null,
      color: c.color ?? null,
      opacidadDada: c.opacidad === undefined ? 0 : 1,
      opacidad: c.opacidad ?? null,
      visible: bit(c.visible),
      panel: bit(c.en_panel),
      ordenDado: c.orden === undefined ? 0 : 1,
      orden: c.orden ?? null,
    },
  );
  const hora = await consultar<{ actualizado_en: Date; version_datos: number }>(
    `SELECT actualizado_en, version_datos FROM dbo.capas WHERE id_capa = @id`,
    { id },
  );
  return { actualizada: new Date(hora[0]?.actualizado_en ?? Date.now()).toISOString(), version_datos: hora[0]?.version_datos ?? 1 };
}

/**
 * Elimina DEFINITIVAMENTE una capa propia: marca eliminado_en (ya no sale en ningún listado ni se puede volver a subir) y borra su
 * archivo de Storage (la cuenta tiene «soft delete», que lo conserva unos días por si hay que recuperarlo a mano).
 * Las copias que se dieron a otros usuarios no se tocan. false = no existe o no es del usuario.
 */
export async function eliminarCapa(id: string, email: string): Promise<boolean> {
  const filas = await consultar<{ ruta_almacenamiento: string }>(
    `SELECT ruta_almacenamiento FROM dbo.capas WHERE id_capa = @id AND propietario_email = @email AND tipo_codigo = N'PROYECTO' AND eliminado_en IS NULL`,
    { id, email },
  );
  const f = filas[0];
  if (!f) return false;
  await consultar(`UPDATE dbo.capas SET eliminado_en = SYSUTCDATETIME() WHERE id_capa = @id AND propietario_email = @email`, { id, email });
  try {
    await borrarBlob('capas', f.ruta_almacenamiento);
  } catch {
    // la capa ya está marcada como eliminada; un archivo huérfano no afecta al usuario
  }
  return true;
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
