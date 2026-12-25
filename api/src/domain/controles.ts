import { consultar, TextoLargo } from '../data/sql';
import { esUuid } from './registros';
import { tiene, type UsuarioActual } from './usuarios';

/**
 * Controles = polígonos de control (DATOS.md §6). Un control es un CONJUNTO DE PUNTOS UNIDOS: no se mide su área. Se guarda una fila en
 * SPCMTCONTR (nombre + contorno dibujado en GeoJSON) y se anota su id en `id_control` de cada registro que contiene. Los datos de los
 * puntos no se tocan, así que una fusión se puede deshacer (borrado lógico del control y `id_control` vacío en sus puntos).
 *
 * Quién puede: cualquiera con el permiso «fusionar_controles» (hoy todos). Un gestor une y ve todos los puntos; cualquier otro, solo los suyos.
 * La densidad por especie se calcula AQUÍ, al leer (no se guarda): animales de la especie / suma de superficies de los puntos donde aparece.
 */

export const MAX_BYTES_CONTROL = 400_000;
export const MIN_PUNTOS = 2;
export const MAX_PUNTOS = 500;
const MAX_VERTICES = 500;
export interface FilaPuntoEspecie {
  punto: string;
  especie: string;
  estadio: string;
  /** Estadios N1…N5 marcados cuando el estado es Ninfa (fichas nuevas). */
  ninfas: string[];
  animales: number;
  superficie_m2: number;
  densidad_ind_m2: number;
}

const SUPERFICIE_POR_DEFECTO_M2 = 20; // la fija el código de la app; solo se usa si un punto no guardó su superficie

/** Ve y edita los controles de todos, o solo los suyos. */
const esGestor = (u: UsuarioActual): boolean => tiene(u, 'editar_fichas_ajenas');
const veTodos = (u: UsuarioActual): boolean => tiene(u, 'ver_fichas_de_todos');

// ───────────────────────── Validación de la entrada ─────────────────────────
export interface EntradaControl {
  nombre: string | null;
  /** GeoJSON `Polygon` ya validado, como texto. */
  geometria: string;
  registros: string[];
  observaciones: string | null;
}

type Par = [number, number];

function orientacion(a: Par, b: Par, c: Par): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** true si algún lado del anillo (sin repetir el cierre) corta a otro que no es contiguo. */
export function anilloSeCruza(v: Par[]): boolean {
  const n = v.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      const a = v[i] as Par, b = v[(i + 1) % n] as Par, c = v[j] as Par, d = v[(j + 1) % n] as Par;
      if (orientacion(a, b, c) * orientacion(a, b, d) < 0 && orientacion(c, d, a) * orientacion(c, d, b) < 0) return true;
    }
  }
  return false;
}

/** Valida un polígono GeoJSON (un solo anillo cerrado, [lon, lat], sin lados que se crucen). Devuelve el texto o null. */
export function validarPoligono(g: unknown): string | null {
  if (typeof g !== 'object' || g === null) return null;
  const o = g as { type?: unknown; coordinates?: unknown };
  if (o.type !== 'Polygon' || !Array.isArray(o.coordinates) || o.coordinates.length !== 1) return null;
  const anillo: unknown = o.coordinates[0];
  if (!Array.isArray(anillo) || anillo.length < 4 || anillo.length > MAX_VERTICES + 1) return null;
  const v: Par[] = [];
  for (const c of anillo as unknown[]) {
    if (!Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number') return null;
    if (!Number.isFinite(c[0]) || !Number.isFinite(c[1]) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90) return null;
    v.push([c[0], c[1]]);
  }
  const ini = v[0] as Par;
  const fin = v[v.length - 1] as Par;
  if (ini[0] !== fin[0] || ini[1] !== fin[1]) return null;
  v.pop();
  if (anilloSeCruza(v)) return null;
  return JSON.stringify({ type: 'Polygon', coordinates: [[...v, v[0] as Par]] });
}

/** Cuerpo de PUT /api/controles/{id}: { nombre?, geometria (GeoJSON Polygon), registros: [uuid, …] }. null si no vale. */
export function leerEntradaControl(cuerpo: unknown): EntradaControl | null {
  if (typeof cuerpo !== 'object' || cuerpo === null) return null;
  const o = cuerpo as Record<string, unknown>;
  const geometria = validarPoligono(o['geometria']);
  if (!geometria) return null;
  const regs = o['registros'];
  if (!Array.isArray(regs) || regs.length < MIN_PUNTOS || regs.length > MAX_PUNTOS || !regs.every(esUuid)) return null;
  const registros = [...new Set(regs.map((r) => r.toLowerCase()))];
  if (registros.length < MIN_PUNTOS) return null;
  let nombre: string | null = null;
  if (o['nombre'] !== undefined && o['nombre'] !== null) {
    if (typeof o['nombre'] !== 'string') return null;
    nombre = o['nombre'].trim().slice(0, 200) || null;
  }
  let observaciones: string | null = null;
  if (o['observaciones'] !== undefined && o['observaciones'] !== null) {
    if (typeof o['observaciones'] !== 'string') return null;
    observaciones = o['observaciones'].trim().slice(0, 1000) || null;
  }
  return { nombre, geometria, registros, observaciones };
}

// ───────────────────────── Resumen (densidad por especie) ─────────────────────────
export interface FilaRespuesta {
  id_registro: string;
  pregunta: string;
  fila: number | null;
  valor_opcion: string | null;
  valor_numero: number | null;
}

export interface EstadioControl {
  estadio: string;
  animales: number;
}
export interface EspecieControl {
  /** Código de la opción de `especie` (p. ej. LOCUSTA_MIGRATORIA). */
  especie: string;
  /** En cuántos puntos del control aparece. */
  puntos: number;
  animales: number;
  /** Suma de la superficie de los transectos de los puntos donde aparece. */
  superficie_m2: number;
  /** animales / superficie_m2 (regla confirmada: animales de la especie / (nº de prospecciones donde aparece × 20 m²)). */
  densidad_ind_m2: number;
  estadios: EstadioControl[];
}
export interface ResumenControl {
  puntos: number;
  superficie_m2: number;
  animales_total: number;
  /** Densidad total del control: animales totales / superficie de todos sus puntos. */
  densidad_ind_m2: number;
  especies: EspecieControl[];
  /** Otras especies: unión de las de todos los puntos. `pregunta` = especies_aves, especies_reptiles… */
  otras_especies: Array<{ pregunta: string; codigo: string }>;
  /** Grupos de otras especies marcados en algún punto (códigos, sin NINGUNA). */
  otros_grupos: string[];
  /** Una fila por punto y especie (con su estado y su densidad), para la tabla detallada del área. */
  filas: FilaPuntoEspecie[];
}

/**
 * Resume un control a partir de las respuestas de sus puntos. Función pura (se prueba sin base de datos).
 * `ids` son los puntos que cuentan; cada fila de especie une `especie`, `estadio` y `animales_20m2` por (punto, fila).
 */
export function resumirControl(ids: string[], respuestas: FilaRespuesta[]): ResumenControl {
  const del = new Set(ids);
  const superficie = new Map<string, number>(); // punto → m²
  const filas = new Map<string, { punto: string; especie?: string; estadio?: string; animales?: number; ninfas: string[] }>();
  const otras = new Map<string, { pregunta: string; codigo: string }>();
  const grupos = new Set<string>();

  for (const r of respuestas) {
    if (!del.has(r.id_registro)) continue;
    if (r.pregunta === 'superficie_m2') {
      if (r.valor_numero !== null && r.valor_numero > 0) superficie.set(r.id_registro, r.valor_numero);
      continue;
    }
    if (r.pregunta !== 'especie' && r.pregunta !== 'estadio' && r.pregunta !== 'animales_20m2' && r.pregunta !== 'estadios_ninfa') continue;
    const clave = `${r.id_registro}|${r.fila ?? 0}`;
    const f = filas.get(clave) ?? { punto: r.id_registro, ninfas: [] };
    if (r.pregunta === 'especie') f.especie = r.valor_opcion ?? undefined;
    else if (r.pregunta === 'estadio') f.estadio = r.valor_opcion ?? undefined;
    else if (r.pregunta === 'estadios_ninfa') {
      if (r.valor_opcion) f.ninfas.push(r.valor_opcion);
    }
    else if (r.valor_numero !== null) f.animales = r.valor_numero;
    filas.set(clave, f);
  }

  const m2 = (punto: string): number => superficie.get(punto) ?? SUPERFICIE_POR_DEFECTO_M2;
  let superficieTotal = 0;
  for (const id of ids) superficieTotal += m2(id);

  const porEspecie = new Map<string, { puntos: Set<string>; animales: number; estadios: Map<string, number> }>();
  let animalesTotal = 0;
  for (const f of filas.values()) {
    if (!f.especie || f.animales === undefined) continue;
    animalesTotal += f.animales;
    const e = porEspecie.get(f.especie) ?? { puntos: new Set<string>(), animales: 0, estadios: new Map<string, number>() };
    e.puntos.add(f.punto);
    e.animales += f.animales;
    const est = /^N\d$/.test(f.estadio ?? '') ? 'NINFA' : (f.estadio ?? '');
    e.estadios.set(est, (e.estadios.get(est) ?? 0) + f.animales);
    porEspecie.set(f.especie, e);
  }

  const especies: EspecieControl[] = [...porEspecie.entries()]
    .map(([especie, e]) => {
      let sup = 0;
      for (const p of e.puntos) sup += m2(p);
      return {
        especie,
        puntos: e.puntos.size,
        animales: e.animales,
        superficie_m2: sup,
        densidad_ind_m2: sup > 0 ? e.animales / sup : 0,
        estadios: [...e.estadios.entries()].map(([estadio, animales]) => ({ estadio, animales })).sort((a, b) => a.estadio.localeCompare(b.estadio)),
      };
    })
    .sort((a, b) => a.especie.localeCompare(b.especie));

  return {
    puntos: ids.length,
    superficie_m2: superficieTotal,
    animales_total: animalesTotal,
    densidad_ind_m2: superficieTotal > 0 ? animalesTotal / superficieTotal : 0,
    especies,
    otras_especies: [...otras.values()].sort((a, b) => (a.pregunta + a.codigo).localeCompare(b.pregunta + b.codigo)),
    otros_grupos: [...grupos].sort(),
    filas: [...filas.values()]
      .filter((f) => f.especie && f.animales !== undefined)
      .map((f) => ({
        punto: f.punto,
        especie: f.especie as string,
        estadio: f.estadio ?? '',
        ninfas: [...f.ninfas].sort(),
        animales: f.animales as number,
        superficie_m2: m2(f.punto),
        densidad_ind_m2: m2(f.punto) > 0 ? (f.animales as number) / m2(f.punto) : 0,
      })),
  };
}

// ───────────────────────── Lectura ─────────────────────────
export interface ControlLeido {
  id: string;
  nombre: string | null;
  observaciones: string | null;
  geometria: unknown;
  creado_por: string;
  creado_por_nombre: string;
  creado_en: string;
  /** Puntos del control que el usuario puede ver. */
  registros: string[];
  /** Nombre de cada uno de esos puntos (el del punto o, si no tiene, fecha + 4 letras del id), para mostrarlos sin cargar las fichas. */
  puntos: Array<{ id: string; nombre: string }>;
  /** true si el control tiene más puntos que los que ve este usuario (el resumen es solo de los que ve). */
  parcial: boolean;
  resumen: ResumenControl;
}

interface FilaControl {
  id_control: string;
  nombre: string | null;
  observaciones: string | null;
  geometria: string | null;
  creado_por: string | null;
  creado_por_nombre: string | null;
  creado_en: Date;
}

/** Controles vigentes visibles para el usuario, con sus puntos y el resumen (densidad por especie incluida). */
export async function listarControles(u: UsuarioActual): Promise<ControlLeido[]> {
  const todos = veTodos(u);
  const parametros = { todos, email: u.email };
  const controles = await consultar<FilaControl>(
    `SELECT c.id_control, c.nombre, c.observaciones, c.geometria, c.creado_por, us.nombre AS creado_por_nombre, c.creado_en
       FROM dbo.SPCMTCONTR c
       LEFT JOIN dbo.usuarios us ON us.email = c.creado_por
      WHERE c.eliminado_en IS NULL
        AND (@todos = 1 OR c.creado_por = @email
             OR EXISTS (SELECT 1 FROM dbo.SPCMTREGIS r WHERE r.id_control = c.id_control AND r.eliminado_en IS NULL AND r.tecnico_email = @email))
      ORDER BY c.creado_en DESC`,
    parametros,
  );
  if (controles.length === 0) return [];

  const miembros = await consultar<{ id_registro: string; id_control: string; nombre_punto: string | null; fecha_hora: Date }>(
    `SELECT r.id_registro, r.id_control, r.nombre_punto, r.fecha_hora
       FROM dbo.SPCMTREGIS r
       JOIN dbo.SPCMTCONTR c ON c.id_control = r.id_control AND c.eliminado_en IS NULL
      WHERE r.eliminado_en IS NULL AND (@todos = 1 OR r.tecnico_email = @email)`,
    parametros,
  );
  const totales = await consultar<{ id_control: string; n: number }>(
    `SELECT r.id_control, COUNT(*) AS n FROM dbo.SPCMTREGIS r
      WHERE r.eliminado_en IS NULL AND r.id_control IS NOT NULL GROUP BY r.id_control`,
  );
  const respuestas = await consultar<FilaRespuesta>(
    `SELECT x.id_registro, x.pregunta, x.fila, x.valor_opcion, x.valor_numero
       FROM dbo.SPCMTRESPU x
       JOIN dbo.SPCMTREGIS r ON r.id_registro = x.id_registro
      WHERE x.eliminado_en IS NULL AND r.eliminado_en IS NULL AND r.id_control IS NOT NULL
        AND (@todos = 1 OR r.tecnico_email = @email)
        AND x.pregunta IN (N'especie', N'estadio', N'animales_20m2', N'superficie_m2', N'estadios_ninfa')`,
    parametros,
  );

  const idsDe = new Map<string, string[]>();
  const nombresDe = new Map<string, Array<{ id: string; nombre: string }>>();
  const dos = (n: number): string => String(n).padStart(2, '0');
  for (const m of miembros) {
    const c = m.id_control.toLowerCase();
    const idr = m.id_registro.toLowerCase();
    const l = idsDe.get(c) ?? [];
    l.push(idr);
    idsDe.set(c, l);
    const d = new Date(m.fecha_hora);
    const nombre = m.nombre_punto ?? `${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}-${idr.replace(/-/g, '').slice(0, 4).toUpperCase()}`;
    const ln = nombresDe.get(c) ?? [];
    ln.push({ id: idr, nombre });
    nombresDe.set(c, ln);
  }
  for (const l of nombresDe.values()) l.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const total = new Map(totales.map((t) => [t.id_control.toLowerCase(), t.n]));
  const normalizadas = respuestas.map((r) => ({ ...r, id_registro: r.id_registro.toLowerCase() }));

  return controles.map((c) => {
    const id = c.id_control.toLowerCase();
    const ids = idsDe.get(id) ?? [];
    return {
      id,
      nombre: c.nombre,
      observaciones: c.observaciones,
      geometria: c.geometria ? (JSON.parse(c.geometria) as unknown) : null,
      creado_por: c.creado_por ?? '',
      creado_por_nombre: c.creado_por_nombre ?? c.creado_por ?? '',
      creado_en: new Date(c.creado_en).toISOString(),
      registros: ids,
      puntos: nombresDe.get(id) ?? [],
      parcial: (total.get(id) ?? 0) > ids.length,
      resumen: resumirControl(ids, normalizadas),
    };
  });
}

// ───────────────────────── Escritura ─────────────────────────
/**
 * Crea o actualiza un control y fija `id_control` en sus puntos, todo en una transacción. Idempotente por UUID: reenviar lo mismo no duplica.
 * Los puntos que ya no vienen quedan libres. Errores de negocio con THROW: 50404 (el control o algún punto no existe / no es visible),
 * 50409 (algún punto ya está en OTRO control).
 */
export const LOTE_GUARDAR_CONTROL = `
SET XACT_ABORT ON;
DECLARE @idc uniqueidentifier = CAST(@id AS uniqueidentifier);
DECLARE @m TABLE (id uniqueidentifier PRIMARY KEY);
INSERT INTO @m (id) SELECT CAST([value] AS uniqueidentifier) FROM OPENJSON(@ids);

BEGIN TRANSACTION;

DECLARE @existe bit = 0, @creador nvarchar(320), @borrado datetime2(3);
SELECT @existe = 1, @creador = creado_por, @borrado = eliminado_en
  FROM dbo.SPCMTCONTR WITH (UPDLOCK, HOLDLOCK) WHERE id_control = @idc;

IF @existe = 1
BEGIN
  IF @borrado IS NOT NULL THROW 50404, N'no_encontrada', 1;
  IF @gestor = 0 AND @creador <> @email THROW 50404, N'no_encontrada', 1;
END

IF (SELECT COUNT(*) FROM dbo.SPCMTREGIS r JOIN @m m ON m.id = r.id_registro
     WHERE r.eliminado_en IS NULL AND (@gestor = 1 OR r.tecnico_email = @email)) <> (SELECT COUNT(*) FROM @m)
  THROW 50404, N'registro_no_encontrado', 1;

IF EXISTS (SELECT 1 FROM dbo.SPCMTREGIS r JOIN @m m ON m.id = r.id_registro WHERE r.id_control IS NOT NULL AND r.id_control <> @idc)
  THROW 50409, N'ya_en_control', 1;

IF @existe = 1
  UPDATE dbo.SPCMTCONTR SET nombre = @nombre, geometria = @geometria, observaciones = @observaciones WHERE id_control = @idc;
ELSE
  INSERT INTO dbo.SPCMTCONTR (id_control, nombre, geometria, creado_por, observaciones) VALUES (@idc, @nombre, @geometria, @email, @observaciones);

UPDATE dbo.SPCMTREGIS SET id_control = NULL WHERE id_control = @idc AND id_registro NOT IN (SELECT id FROM @m);
UPDATE dbo.SPCMTREGIS SET id_control = @idc WHERE id_registro IN (SELECT id FROM @m) AND (id_control IS NULL OR id_control <> @idc);

COMMIT TRANSACTION;
`;

export type ResultadoControl = { tipo: 'ok'; puntos: number } | { tipo: 'no_encontrada' | 'conflicto' | 'invalido' };

function numeroError(e: unknown): number | undefined {
  const n = (e as { number?: unknown } | null)?.number;
  return typeof n === 'number' ? n : undefined;
}

export async function guardarControl(id: string, usuario: UsuarioActual, cuerpo: unknown, log: (mensaje: string) => void): Promise<ResultadoControl> {
  const entrada = leerEntradaControl(cuerpo);
  if (!entrada) {
    log('Control rechazado: cuerpo no válido');
    return { tipo: 'invalido' };
  }
  try {
    await consultar(LOTE_GUARDAR_CONTROL, {
      id,
      email: usuario.email,
      gestor: esGestor(usuario),
      nombre: entrada.nombre,
      observaciones: entrada.observaciones,
      geometria: new TextoLargo(entrada.geometria),
      ids: JSON.stringify(entrada.registros),
    });
  } catch (e) {
    const n = numeroError(e);
    if (n === 50404) {
      log(`Control no guardado (${usuario.email}): control o puntos no encontrados`);
      return { tipo: 'no_encontrada' };
    }
    if (n === 50409) {
      log(`Control no guardado (${usuario.email}): algún punto ya está en otro control`);
      return { tipo: 'conflicto' };
    }
    throw e;
  }
  log(`Control guardado: ${id} (${entrada.registros.length} puntos) por ${usuario.email}`);
  return { tipo: 'ok', puntos: entrada.registros.length };
}

/**
 * Deshace un control (borrado lógico) y deja libres sus puntos. Lo hace quien lo creó o un gestor. Idempotente: si ya estaba deshecho, ok.
 * Si no existe o es de otro, 404 (no se revela que existe).
 */
export async function borrarControl(id: string, usuario: UsuarioActual, log: (mensaje: string) => void): Promise<{ tipo: 'ok' | 'no_encontrada' }> {
  const previo = (
    await consultar<{ creado_por: string | null; eliminado_en: Date | null }>(`SELECT creado_por, eliminado_en FROM dbo.SPCMTCONTR WHERE id_control = @id`, { id })
  )[0];
  if (!previo) return { tipo: 'no_encontrada' };
  if (!esGestor(usuario) && previo.creado_por !== usuario.email) {
    log(`Deshacer control denegado: ${usuario.email} intenta deshacer un control de otro usuario`);
    return { tipo: 'no_encontrada' };
  }
  if (previo.eliminado_en) return { tipo: 'ok' };
  await consultar(
    `SET XACT_ABORT ON;
     BEGIN TRANSACTION;
     UPDATE dbo.SPCMTCONTR SET eliminado_en = SYSUTCDATETIME() WHERE id_control = @id AND eliminado_en IS NULL;
     UPDATE dbo.SPCMTREGIS SET id_control = NULL WHERE id_control = @id;
     COMMIT TRANSACTION;`,
    { id },
  );
  log(`Control deshecho: ${id} por ${usuario.email}`);
  return { tipo: 'ok' };
}
