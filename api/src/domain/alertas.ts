import { consultar } from '../data/sql';
import type { UsuarioActual } from './usuarios';

/**
 * Alertas (db/021_alertas.sql). Al guardar una ficha COMPLETA, `evaluarAlertas` mira las reglas activas del formulario
 * (pregunta numérica + condición + umbral) y crea una alerta por cada destinatario. Cada destinatario ve y borra las suyas;
 * borrar una alerta nunca toca la ficha. Es idempotente: guardar la misma ficha otra vez no duplica alertas.
 * El envío por correo y push se añade después: las columnas correo_enviado_en / push_enviado_en ya están previstas.
 */
export const OPERADORES = ['>', '>=', '<', '<='] as const;
export type Operador = (typeof OPERADORES)[number];

const esGestor = (u: UsuarioActual): boolean => u.esSuperusuario || u.rol === 'gestor';
export { esGestor };

export interface Alerta {
  id: string;
  id_registro: string;
  regla: string;
  valor: number | null;
  umbral: number | null;
  operador: string;
  unidad: string | null;
  creada_en: string;
  nombre_punto: string | null;
  tecnico: string | null;
  lat: number | null;
  lon: number | null;
  fecha_hora: string | null;
  id_formulario: string;
}

const MAX_ALERTAS = 200;

/** Alertas pendientes (no descartadas) del usuario, de la más reciente a la más antigua. */
export async function listarAlertas(u: UsuarioActual): Promise<Alerta[]> {
  const filas = await consultar<Record<string, unknown>>(
    `SELECT TOP (${MAX_ALERTAS}) CONVERT(nvarchar(36), a.id_alerta) AS id, CONVERT(nvarchar(36), a.id_registro) AS id_registro,
            r.nombre AS regla, r.operador, a.valor, a.umbral, a.creada_en, g.nombre_punto, g.tecnico_email AS tecnico,
            g.lat, g.lon, g.fecha_hora, r.id_formulario
       FROM dbo.alertas a
       JOIN dbo.alertas_reglas r ON r.id_regla = a.id_regla
       JOIN dbo.SPCMTREGIS g ON g.id_registro = a.id_registro AND g.eliminado_en IS NULL
      WHERE a.email = @email AND a.descartada_en IS NULL
      ORDER BY a.creada_en DESC`,
    { email: u.email },
  );
  return filas.map((f) => ({
    id: String(f['id']).toLowerCase(),
    id_registro: String(f['id_registro']).toLowerCase(),
    regla: String(f['regla']),
    operador: String(f['operador']),
    valor: f['valor'] === null ? null : Number(f['valor']),
    umbral: f['umbral'] === null ? null : Number(f['umbral']),
    unidad: null,
    creada_en: new Date(f['creada_en'] as Date).toISOString(),
    nombre_punto: (f['nombre_punto'] as string | null) ?? null,
    tecnico: (f['tecnico'] as string | null) ?? null,
    lat: f['lat'] === null || f['lat'] === undefined ? null : Number(f['lat']),
    lon: f['lon'] === null || f['lon'] === undefined ? null : Number(f['lon']),
    fecha_hora: f['fecha_hora'] ? new Date(f['fecha_hora'] as Date).toISOString() : null,
    id_formulario: String(f['id_formulario']),
  }));
}

/** Descarta una alerta del usuario (idempotente). Solo afecta a la suya. */
export async function descartarAlerta(u: UsuarioActual, id: string): Promise<void> {
  await consultar(
    `UPDATE dbo.alertas SET descartada_en = SYSUTCDATETIME() WHERE id_alerta = CAST(@id AS uniqueidentifier) AND email = @email AND descartada_en IS NULL`,
    { id, email: u.email },
  );
}

/** Descarta todas las alertas pendientes del usuario. Devuelve cuántas. */
export async function descartarTodas(u: UsuarioActual): Promise<number> {
  const f = await consultar<{ n: number }>(
    `UPDATE dbo.alertas SET descartada_en = SYSUTCDATETIME() WHERE email = @email AND descartada_en IS NULL; SELECT @@ROWCOUNT AS n;`,
    { email: u.email },
  );
  return f[0]?.n ?? 0;
}

// ───────────────────────── Evaluación al completar una ficha ─────────────────────────
/**
 * Crea las alertas de un registro ya guardado. Vale para valores de la ficha (p. ej. la densidad total) y para los de bloques repetibles (la densidad de cada especie/estado): en ese caso salta si cualquier fila cumple.
 * Si no hay reglas o destinatarios, no hace nada. Nunca lanza hacia arriba: un fallo aquí no debe impedir guardar la ficha.
 */
export async function evaluarAlertas(idRegistro: string, log: (m: string) => void): Promise<number> {
  try {
    // Una alerta por regla, registro y destinatario. Si la pregunta es de un bloque repetible (p. ej. la densidad de cada especie),
    // salta cuando CUALQUIER fila cumple la condición (máximo para > y >=, mínimo para < y <=) y guarda ese valor.
    const f = await consultar<{ n: number }>(
      `INSERT INTO dbo.alertas (id_regla, id_registro, email, valor, umbral)
         SELECT x.id_regla, x.id_registro, x.email, x.valor, x.umbral
           FROM (
             SELECT r.id_regla, g.id_registro, d.email, r.umbral, r.operador,
                    CASE WHEN r.operador IN (N'>', N'>=') THEN MAX(v.valor_numero) ELSE MIN(v.valor_numero) END AS valor
               FROM dbo.SPCMTREGIS g
               JOIN dbo.alertas_reglas r ON r.id_formulario = g.id_formulario AND r.activa = 1 AND r.eliminada_en IS NULL AND r.umbral IS NOT NULL
               JOIN dbo.SPCMTRESPU v ON v.id_registro = g.id_registro AND v.pregunta = r.pregunta
                                    AND v.eliminado_en IS NULL AND v.valor_numero IS NOT NULL
               CROSS JOIN dbo.alertas_destinatarios d
              WHERE g.id_registro = CAST(@id AS uniqueidentifier) AND g.eliminado_en IS NULL AND g.estado IN (N'COMPLETO', N'VALIDADO')
                AND d.activo = 1
              GROUP BY r.id_regla, g.id_registro, d.email, r.umbral, r.operador
           ) x
          WHERE ((x.operador = N'>' AND x.valor > x.umbral) OR (x.operador = N'>=' AND x.valor >= x.umbral)
              OR (x.operador = N'<' AND x.valor < x.umbral) OR (x.operador = N'<=' AND x.valor <= x.umbral))
            AND NOT EXISTS (SELECT 1 FROM dbo.alertas a WHERE a.id_regla = x.id_regla AND a.id_registro = x.id_registro AND a.email = x.email);
       SELECT @@ROWCOUNT AS n;`,
      { id: idRegistro },
    );
    const n = f[0]?.n ?? 0;
    if (n > 0) log(`Alertas creadas: ${n} (registro ${idRegistro})`);
    return n;
  } catch (e) {
    log(`No se pudieron evaluar las alertas (${e instanceof Error ? e.message : String(e)})`);
    return 0;
  }
}

// ───────────────────────── Umbrales (para pintar en rojo en el móvil) ─────────────────────────
export interface Umbral {
  id_formulario: string;
  pregunta: string;
  operador: string;
  umbral: number;
}
export async function listarUmbrales(): Promise<Umbral[]> {
  const f = await consultar<Umbral>(
    `SELECT id_formulario, pregunta, operador, CAST(umbral AS float) AS umbral FROM dbo.alertas_reglas
      WHERE activa = 1 AND eliminada_en IS NULL AND umbral IS NOT NULL`,
  );
  return f.map((x) => ({ ...x, umbral: Number(x.umbral) }));
}

// ───────────────────────── Configuración (solo gestor) ─────────────────────────
export interface Regla {
  id_regla: number;
  nombre: string;
  id_formulario: string;
  pregunta: string;
  operador: string;
  umbral: number | null;
  activa: boolean;
}
export interface Destinatario {
  email: string;
  nombre: string;
  rol: string;
  activo: boolean;
  por_correo: boolean;
  por_push: boolean;
}
export interface CampoNumerico {
  codigo: string;
  texto: string;
  unidad: string | null;
}
export interface FormularioConCampos {
  id_formulario: string;
  nombre: string;
  campos: CampoNumerico[];
}
export interface ConfigAlertas {
  reglas: Regla[];
  destinatarios: Destinatario[];
  formularios: FormularioConCampos[];
}

const TIPOS_NUMERICOS = new Set(['NUMERO_ENTERO', 'NUMERO_DECIMAL', 'CALCULADO']);

/** Campos numéricos de la última versión publicada de cada formulario (los de bloques repetibles se marcan «en cada fila»). */
async function formulariosConCampos(): Promise<FormularioConCampos[]> {
  const filas = await consultar<{ id_formulario: string; nombre: string; definicion_json: string | null }>(
    `SELECT f.id_formulario, f.nombre, v.definicion_json
       FROM dbo.SPCMTFORMU f
       JOIN dbo.SPCMTVERSI v ON v.id_formulario = f.id_formulario AND v.estado = N'PUBLICADA'
        AND v.version = (SELECT MAX(version) FROM dbo.SPCMTVERSI WHERE id_formulario = f.id_formulario AND estado = N'PUBLICADA')
      WHERE f.activo = 1 AND f.eliminado_en IS NULL ORDER BY f.nombre`,
  );
  const salida: FormularioConCampos[] = [];
  for (const f of filas) {
    const campos: CampoNumerico[] = [];
    try {
      const def = JSON.parse(f.definicion_json ?? '{}') as {
        bloques?: Array<{ repetible?: boolean; preguntas?: Array<{ codigo: string; texto: string; tipo_respuesta: string; unidad: string | null }> }>;
      };
      for (const b of def.bloques ?? []) {
        for (const p of b.preguntas ?? []) {
          if (TIPOS_NUMERICOS.has(p.tipo_respuesta)) campos.push({ codigo: p.codigo, texto: b.repetible ? `${p.texto} (en cada fila)` : p.texto, unidad: p.unidad ?? null });
        }
      }
    } catch {
      /* definición ilegible: el formulario sale sin campos */
    }
    salida.push({ id_formulario: f.id_formulario, nombre: f.nombre, campos });
  }
  return salida;
}

export async function leerConfig(): Promise<ConfigAlertas> {
  const reglas = (
    await consultar<Record<string, unknown>>(
      `SELECT id_regla, nombre, id_formulario, pregunta, operador, CAST(umbral AS float) AS umbral, activa
         FROM dbo.alertas_reglas WHERE eliminada_en IS NULL ORDER BY id_regla`,
    )
  ).map((r) => ({
    id_regla: Number(r['id_regla']),
    nombre: String(r['nombre']),
    id_formulario: String(r['id_formulario']),
    pregunta: String(r['pregunta']),
    operador: String(r['operador']),
    umbral: r['umbral'] === null ? null : Number(r['umbral']),
    activa: Boolean(r['activa']),
  }));
  const destinatarios = (
    await consultar<Record<string, unknown>>(
      `SELECT u.email, u.nombre, u.rol_codigo AS rol, d.activo, d.por_correo, d.por_push
         FROM dbo.usuarios u LEFT JOIN dbo.alertas_destinatarios d ON d.email = u.email
        WHERE u.activo = 1 AND u.eliminado_en IS NULL ORDER BY u.nombre, u.email`,
    )
  ).map((d) => ({
    email: String(d['email']),
    nombre: String(d['nombre'] ?? ''),
    rol: String(d['rol']),
    activo: Boolean(d['activo']),
    por_correo: d['por_correo'] === null ? true : Boolean(d['por_correo']),
    por_push: d['por_push'] === null ? true : Boolean(d['por_push']),
  }));
  return { reglas, destinatarios, formularios: await formulariosConCampos() };
}

export interface EntradaRegla {
  id_regla: number | null;
  nombre: string;
  id_formulario: string;
  pregunta: string;
  operador: Operador;
  umbral: number;
  activa: boolean;
}
export function leerEntradaRegla(c: unknown): EntradaRegla | null {
  if (typeof c !== 'object' || c === null) return null;
  const o = c as Record<string, unknown>;
  const id = o['id_regla'];
  const nombre = o['nombre'];
  const f = o['id_formulario'];
  const p = o['pregunta'];
  const op = o['operador'];
  const um = o['umbral'];
  if (id !== null && id !== undefined && (typeof id !== 'number' || !Number.isInteger(id) || id < 1)) return null;
  if (typeof nombre !== 'string' || nombre.trim().length < 1 || nombre.length > 100) return null;
  if (typeof f !== 'string' || f.length < 1 || f.length > 50) return null;
  if (typeof p !== 'string' || p.length < 1 || p.length > 100) return null;
  if (typeof op !== 'string' || !(OPERADORES as readonly string[]).includes(op)) return null;
  if (typeof um !== 'number' || !Number.isFinite(um) || Math.abs(um) > 1e9) return null;
  return { id_regla: (id as number | null | undefined) ?? null, nombre: nombre.trim(), id_formulario: f, pregunta: p, operador: op as Operador, umbral: um, activa: o['activa'] !== false };
}

/** Crea o actualiza una regla. 404 si el formulario no existe o no tiene ese campo numérico. */
export async function guardarRegla(e: EntradaRegla): Promise<{ tipo: 'ok'; id_regla: number } | { tipo: 'no_encontrada' }> {
  const forms = await formulariosConCampos();
  const f = forms.find((x) => x.id_formulario === e.id_formulario);
  if (!f || !f.campos.some((c) => c.codigo === e.pregunta)) return { tipo: 'no_encontrada' };
  if (e.id_regla === null) {
    const r = await consultar<{ id: number }>(
      `INSERT INTO dbo.alertas_reglas (nombre, id_formulario, pregunta, operador, umbral, activa) VALUES (@n, @f, @p, @o, @u, @a);
       SELECT CAST(SCOPE_IDENTITY() AS int) AS id;`,
      { n: e.nombre, f: e.id_formulario, p: e.pregunta, o: e.operador, u: e.umbral, a: e.activa },
    );
    return { tipo: 'ok', id_regla: r[0]?.id ?? 0 };
  }
  const r = await consultar<{ n: number }>(
    `UPDATE dbo.alertas_reglas SET nombre = @n, id_formulario = @f, pregunta = @p, operador = @o, umbral = @u, activa = @a
      WHERE id_regla = @id AND eliminada_en IS NULL; SELECT @@ROWCOUNT AS n;`,
    { id: e.id_regla, n: e.nombre, f: e.id_formulario, p: e.pregunta, o: e.operador, u: e.umbral, a: e.activa },
  );
  return (r[0]?.n ?? 0) > 0 ? { tipo: 'ok', id_regla: e.id_regla } : { tipo: 'no_encontrada' };
}

export async function borrarRegla(id: number): Promise<void> {
  await consultar(`UPDATE dbo.alertas_reglas SET eliminada_en = SYSUTCDATETIME(), activa = 0 WHERE id_regla = @id AND eliminada_en IS NULL`, { id });
}

export interface EntradaDestinatario {
  email: string;
  activo: boolean;
  por_correo: boolean;
  por_push: boolean;
}
export function leerEntradaDestinatario(c: unknown): EntradaDestinatario | null {
  if (typeof c !== 'object' || c === null) return null;
  const o = c as Record<string, unknown>;
  const e = o['email'];
  if (typeof e !== 'string' || e.length < 3 || e.length > 320 || !e.includes('@')) return null;
  for (const k of ['activo', 'por_correo', 'por_push']) if (typeof o[k] !== 'boolean') return null;
  return { email: e.toLowerCase(), activo: o['activo'] as boolean, por_correo: o['por_correo'] as boolean, por_push: o['por_push'] as boolean };
}
export async function guardarDestinatario(e: EntradaDestinatario): Promise<{ tipo: 'ok' | 'no_encontrada' }> {
  const u = await consultar<{ x: number }>(`SELECT 1 AS x FROM dbo.usuarios WHERE email = @e AND activo = 1 AND eliminado_en IS NULL`, { e: e.email });
  if (u.length === 0) return { tipo: 'no_encontrada' };
  await consultar(
    `MERGE dbo.alertas_destinatarios AS t USING (SELECT @e AS email) AS s ON t.email = s.email
       WHEN MATCHED THEN UPDATE SET activo = @a, por_correo = @c, por_push = @p
       WHEN NOT MATCHED THEN INSERT (email, activo, por_correo, por_push) VALUES (@e, @a, @c, @p);`,
    { e: e.email, a: e.activo, c: e.por_correo, p: e.por_push },
  );
  return { tipo: 'ok' };
}
