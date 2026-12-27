import { consultar } from '../data/sql';
import type { UsuarioActual } from './usuarios';

/**
 * Alertas (db/021_alertas.sql). Al guardar una ficha COMPLETA, `evaluarAlertas` mira las reglas activas del formulario
 * (pregunta numérica + condición + umbral) y crea una alerta por cada destinatario. Cada destinatario ve y borra las suyas;
 * borrar una alerta nunca toca la ficha. Es idempotente: guardar la misma ficha otra vez no duplica alertas.
 * El envío por correo y push se añade después: las columnas correo_enviado_en / push_enviado_en ya están previstas.
 */
export const OPERADORES = ['>', '>=', '<', '<=', '='] as const;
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
  /** Qué disparó la alerta (p. ej. «Locusta migratoria · densidad 32,5 ind/m²»), si la regla tiene condiciones. */
  detalle: string | null;
}

const MAX_ALERTAS = 200;

/** Alertas pendientes (no descartadas) del usuario, de la más reciente a la más antigua. */
export async function listarAlertas(u: UsuarioActual): Promise<Alerta[]> {
  const filas = await consultar<Record<string, unknown>>(
    `SELECT TOP (${MAX_ALERTAS}) CONVERT(nvarchar(36), a.id_alerta) AS id, CONVERT(nvarchar(36), a.id_registro) AS id_registro,
            r.nombre AS regla, r.operador, a.valor, a.umbral, a.creada_en, g.nombre_punto, g.tecnico_email AS tecnico,
            g.lat, g.lon, g.fecha_hora, r.id_formulario, a.detalle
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
    operador: f['operador'] === null || f['operador'] === undefined ? '' : String(f['operador']),
    detalle: (f['detalle'] as string | null) ?? null,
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
export type Campo = 'densidad' | 'especie';
export interface Condicion {
  campo: Campo;
  operador: Operador;
  valor_numero: number | null;
  valor_texto: string | null;
}
export interface FilaEspecie {
  especie: string | null;
  densidad: number | null;
}

/** Pregunta de la ficha que corresponde a cada campo de una condición. */
const PREGUNTA_DENSIDAD = 'densidad_fila_ind_m2';
const PREGUNTA_ESPECIE = 'especie';
/** Especies de otros grupos (ensíferos, mantodeos, aves…): preguntas `especies_<grupo>` sin fila ni densidad. */
const PREFIJO_OTRAS = 'especies_';
const PREGUNTA_GRUPOS = 'grupos_otras_especies';

const comparar = (op: Operador, a: number, b: number): boolean =>
  op === '>' ? a > b : op === '>=' ? a >= b : op === '<' ? a < b : op === '<=' ? a <= b : Math.abs(a - b) < 5e-5;

/** ¿Esta fila (una especie y su densidad) cumple la condición? Sin el dato, no cumple. */
export function cumpleCondicion(c: Condicion, f: FilaEspecie): boolean {
  if (c.campo === 'especie') return f.especie !== null && c.valor_texto !== null && f.especie === c.valor_texto;
  return f.densidad !== null && c.valor_numero !== null && comparar(c.operador, f.densidad, c.valor_numero);
}

/** ¿Cumple la fila la regla? «Y» = todas las condiciones, «O» = alguna. */
export function cumpleRegla(comb: 'Y' | 'O', condiciones: Condicion[], f: FilaEspecie): boolean {
  if (condiciones.length === 0) return false;
  return comb === 'Y' ? condiciones.every((c) => cumpleCondicion(c, f)) : condiciones.some((c) => cumpleCondicion(c, f));
}

const fmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const TEXTO_OP: Record<string, string> = { '>': '>', '>=': '≥', '<': '<', '<=': '≤', '=': '=' };

/** Etiquetas de las especies de un formulario (última versión publicada). */
async function etiquetasEspecies(idFormulario: string): Promise<Map<string, string>> {
  const f = (await formulariosConCampos()).find((x) => x.id_formulario === idFormulario);
  return new Map((f?.especies ?? []).map((e) => [e.codigo, e.etiqueta]));
}

/**
 * Crea las alertas de un registro ya guardado. Cada regla (varias condiciones unidas por Y/O) se evalúa sobre CADA FILA de especie
 * de la ficha: salta si alguna fila la cumple. Una alerta por regla, registro y destinatario (gestores); guardar otra vez no duplica.
 * Si no hay reglas o destinatarios, no hace nada. Nunca lanza hacia arriba: un fallo aquí no debe impedir guardar la ficha.
 */
export async function evaluarAlertas(idRegistro: string, log: (m: string) => void): Promise<number> {
  try {
    const reg = await consultar<{ id_formulario: string; estado: string }>(
      `SELECT id_formulario, estado FROM dbo.SPCMTREGIS WHERE id_registro = CAST(@id AS uniqueidentifier) AND eliminado_en IS NULL`,
      { id: idRegistro },
    );
    const r0 = reg[0];
    if (!r0 || (r0.estado !== 'COMPLETO' && r0.estado !== 'VALIDADO')) return 0;

    const reglas = await consultar<{ id_regla: number; nombre: string; combinador: string }>(
      `SELECT id_regla, nombre, combinador FROM dbo.alertas_reglas WHERE id_formulario = @f AND activa = 1 AND eliminada_en IS NULL`,
      { f: r0.id_formulario },
    );
    if (reglas.length === 0) return 0;
    const destinatarios = await consultar<{ email: string }>(
      `SELECT d.email FROM dbo.alertas_destinatarios d
         JOIN dbo.usuarios u ON u.email = d.email AND u.activo = 1 AND u.eliminado_en IS NULL AND (u.rol_codigo = N'gestor' OR u.es_superusuario = 1)
        WHERE d.activo = 1`,
    );
    if (destinatarios.length === 0) return 0;
    // Reglas que cada gestor ha desmarcado (no quiere esos avisos)
    const excluidas = await consultar<{ email: string; id_regla: number }>(`SELECT email, id_regla FROM dbo.alertas_destinatarios_excluidas`);
    const noQuiere = new Set(excluidas.map((x) => `${x.email.toLowerCase()}|${x.id_regla}`));

    const condRows = await consultar<{ id_regla: number; campo: string; operador: string; valor_numero: number | null; valor_texto: string | null }>(
      `SELECT id_regla, campo, operador, CAST(valor_numero AS float) AS valor_numero, valor_texto FROM dbo.alertas_condiciones
        WHERE id_regla IN (SELECT id_regla FROM dbo.alertas_reglas WHERE id_formulario = @f AND activa = 1 AND eliminada_en IS NULL) ORDER BY id_regla, orden`,
      { f: r0.id_formulario },
    );
    const respuestas = await consultar<{ fila: number; pregunta: string; valor_opcion: string | null; valor_numero: number | null }>(
      `SELECT fila, pregunta, valor_opcion, CAST(valor_numero AS float) AS valor_numero FROM dbo.SPCMTRESPU
        WHERE id_registro = CAST(@id AS uniqueidentifier) AND eliminado_en IS NULL AND fila IS NOT NULL AND pregunta IN (@pe, @pd)`,
      { id: idRegistro, pe: PREGUNTA_ESPECIE, pd: PREGUNTA_DENSIDAD },
    );
    const filas = new Map<number, FilaEspecie>();
    for (const x of respuestas) {
      const f = filas.get(x.fila) ?? { especie: null, densidad: null };
      if (x.pregunta === PREGUNTA_ESPECIE) f.especie = x.valor_opcion;
      else f.densidad = x.valor_numero === null ? null : Number(x.valor_numero);
      filas.set(x.fila, f);
    }
    // Especies observadas de otros grupos: cuentan como filas sin densidad (sirven para reglas de «presencia de especie»)
    const otras = await consultar<{ valor_opcion: string | null }>(
      `SELECT valor_opcion FROM dbo.SPCMTRESPU
        WHERE id_registro = CAST(@id AS uniqueidentifier) AND eliminado_en IS NULL AND valor_opcion IS NOT NULL AND pregunta LIKE N'especies[_]%'`,
      { id: idRegistro },
    );
    let extra = 0;
    for (const x of otras) if (x.valor_opcion && x.valor_opcion !== 'OTRO') filas.set(-1 - extra++, { especie: x.valor_opcion, densidad: null });
    if (filas.size === 0) return 0;
    const etiquetas = await etiquetasEspecies(r0.id_formulario);

    let creadas = 0;
    for (const regla of reglas) {
      const conds: Condicion[] = condRows
        .filter((c) => c.id_regla === regla.id_regla)
        .map((c) => ({ campo: c.campo as Campo, operador: c.operador as Operador, valor_numero: c.valor_numero === null ? null : Number(c.valor_numero), valor_texto: c.valor_texto }));
      const comb = regla.combinador.trim() === 'O' ? 'O' : 'Y';
      const cumplen = [...filas.values()].filter((f) => cumpleRegla(comb, conds, f));
      if (cumplen.length === 0) continue;
      // La fila «más fuerte»: la de mayor densidad (si la regla mira la densidad con > / >=, es la que más se pasa)
      const mejor = cumplen.reduce((a, b) => ((b.densidad ?? -Infinity) > (a.densidad ?? -Infinity) ? b : a));
      const dens = conds.find((c) => c.campo === 'densidad' && c.valor_numero !== null);
      const detalle = [
        mejor.especie ? (etiquetas.get(mejor.especie) ?? mejor.especie) : null,
        mejor.densidad !== null ? `densidad ${fmt.format(mejor.densidad)} ind/m²` : null,
        cumplen.length > 1 ? `(${cumplen.length} filas)` : null,
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 400);
      for (const d of destinatarios) {
        if (noQuiere.has(`${d.email.toLowerCase()}|${regla.id_regla}`)) continue;
        const x = await consultar<{ n: number }>(
          `INSERT INTO dbo.alertas (id_regla, id_registro, email, valor, umbral, detalle)
             SELECT @r, CAST(@id AS uniqueidentifier), @e, @v, @u, @d
              WHERE NOT EXISTS (SELECT 1 FROM dbo.alertas a WHERE a.id_regla = @r AND a.id_registro = CAST(@id AS uniqueidentifier) AND a.email = @e);
           SELECT @@ROWCOUNT AS n;`,
          { r: regla.id_regla, id: idRegistro, e: d.email, v: mejor.densidad, u: dens?.valor_numero ?? null, d: detalle || null },
        );
        creadas += x[0]?.n ?? 0;
      }
    }
    if (creadas > 0) log(`Alertas creadas: ${creadas} (registro ${idRegistro})`);
    return creadas;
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
/** Solo las reglas simples (una única condición de densidad con >, >=, < o <=): son las que el móvil sabe pintar en rojo. */
export async function listarUmbrales(): Promise<Umbral[]> {
  const f = await consultar<Umbral>(
    `SELECT r.id_formulario, N'${PREGUNTA_DENSIDAD}' AS pregunta, c.operador, CAST(c.valor_numero AS float) AS umbral
       FROM dbo.alertas_reglas r JOIN dbo.alertas_condiciones c ON c.id_regla = r.id_regla
      WHERE r.activa = 1 AND r.eliminada_en IS NULL AND c.campo = N'densidad' AND c.operador <> N'=' AND c.valor_numero IS NOT NULL
        AND (SELECT COUNT(*) FROM dbo.alertas_condiciones x WHERE x.id_regla = r.id_regla) = 1`,
  );
  return f.map((x) => ({ ...x, umbral: Number(x.umbral) }));
}

// ───────────────────────── Configuración (solo gestor) ─────────────────────────
export interface CondicionRegla {
  campo: Campo;
  operador: Operador;
  valor_numero: number | null;
  valor_texto: string | null;
}
export interface Regla {
  id_regla: number;
  nombre: string;
  id_formulario: string;
  /** 'Y' = se cumplen todas las condiciones; 'O' = basta una. */
  combinador: 'Y' | 'O';
  condiciones: CondicionRegla[];
  activa: boolean;
}
export interface Destinatario {
  email: string;
  nombre: string;
  rol: string;
  activo: boolean;
  por_correo: boolean;
  por_push: boolean;
  /** Ids de las reglas (no borradas) a las que está suscrito. */
  reglas_suscritas: number[];
}
export interface FormularioConCampos {
  id_formulario: string;
  nombre: string;
  /** El formulario tiene la densidad de cada fila (especie y estado). */
  densidad: boolean;
  /** Especies posibles (si el formulario tiene la pregunta «especie» en un bloque repetible). */
  especies: Array<{ codigo: string; etiqueta: string; grupo: string }>;
}
export interface ConfigAlertas {
  reglas: Regla[];
  destinatarios: Destinatario[];
  formularios: FormularioConCampos[];
}

/** Formularios con lo que se puede vigilar: la densidad de cada fila y la especie (de la última versión publicada). */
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
    let densidad = false;
    let especies: Array<{ codigo: string; etiqueta: string; grupo: string }> = [];
    try {
      type Preg = { codigo: string; catalogo?: string | null };
      const def = JSON.parse(f.definicion_json ?? '{}') as {
        bloques?: Array<{ repetible?: boolean; preguntas?: Preg[] }>;
        catalogos?: Record<string, { opciones?: Array<{ codigo: string; etiqueta: string }> }>;
      };
      const opciones = (cat?: string | null) => (cat ? (def.catalogos?.[cat]?.opciones ?? []) : []);
      for (const b of def.bloques ?? []) {
        if (!b.repetible) continue;
        for (const p of b.preguntas ?? []) {
          if (p.codigo === PREGUNTA_DENSIDAD) densidad = true;
          if (p.codigo === PREGUNTA_ESPECIE && p.catalogo) especies = opciones(p.catalogo).map((o) => ({ codigo: o.codigo, etiqueta: o.etiqueta, grupo: 'Ortópteros' }));
        }
      }
      // Todas las especies de los demás grupos (ensíferos, mantodeos, aves…), cada una por su nombre y sin la opción genérica «Otro»
      if (especies.length > 0) {
        const grupos = new Map(opciones(Object.values(def.bloques ?? []).flatMap((b) => b.preguntas ?? []).find((p) => p.codigo === PREGUNTA_GRUPOS)?.catalogo).map((o) => [o.codigo, o.etiqueta]));
        for (const b of def.bloques ?? []) {
          for (const p of b.preguntas ?? []) {
            if (!p.codigo.startsWith(PREFIJO_OTRAS) || !p.catalogo) continue;
            const clave = p.codigo.slice(PREFIJO_OTRAS.length).toUpperCase();
            const grupo = grupos.get(clave) ?? clave.charAt(0) + clave.slice(1).toLowerCase();
            for (const o of opciones(p.catalogo)) if (o.codigo !== 'OTRO') especies.push({ codigo: o.codigo, etiqueta: o.etiqueta, grupo });
          }
        }
      }
    } catch {
      /* definición ilegible: el formulario sale sin campos */
    }
    salida.push({ id_formulario: f.id_formulario, nombre: f.nombre, densidad, especies });
  }
  return salida;
}

export async function leerConfig(): Promise<ConfigAlertas> {
  const filasRegla = await consultar<Record<string, unknown>>(
    `SELECT id_regla, nombre, id_formulario, combinador, activa FROM dbo.alertas_reglas WHERE eliminada_en IS NULL ORDER BY id_regla`,
  );
  const conds = await consultar<Record<string, unknown>>(
    `SELECT c.id_regla, c.campo, c.operador, CAST(c.valor_numero AS float) AS valor_numero, c.valor_texto
       FROM dbo.alertas_condiciones c JOIN dbo.alertas_reglas r ON r.id_regla = c.id_regla AND r.eliminada_en IS NULL ORDER BY c.id_regla, c.orden`,
  );
  const reglas: Regla[] = filasRegla.map((r) => ({
    id_regla: Number(r['id_regla']),
    nombre: String(r['nombre']),
    id_formulario: String(r['id_formulario']),
    combinador: String(r['combinador']).trim() === 'O' ? 'O' : 'Y',
    condiciones: conds
      .filter((c) => Number(c['id_regla']) === Number(r['id_regla']))
      .map((c) => ({
        campo: String(c['campo']) as Campo,
        operador: String(c['operador']) as Operador,
        valor_numero: c['valor_numero'] === null ? null : Number(c['valor_numero']),
        valor_texto: (c['valor_texto'] as string | null) ?? null,
      })),
    activa: Boolean(r['activa']),
  }));
  const excl = await consultar<{ email: string; id_regla: number }>(`SELECT email, id_regla FROM dbo.alertas_destinatarios_excluidas`);
  const noQuiere = new Set(excl.map((x) => `${x.email.toLowerCase()}|${x.id_regla}`));
  // Solo los gestores (y el superusuario) pueden recibir alertas
  const destinatarios = (
    await consultar<Record<string, unknown>>(
      `SELECT u.email, u.nombre, u.rol_codigo AS rol, d.activo, d.por_correo, d.por_push
         FROM dbo.usuarios u LEFT JOIN dbo.alertas_destinatarios d ON d.email = u.email
        WHERE u.activo = 1 AND u.eliminado_en IS NULL AND (u.rol_codigo = N'gestor' OR u.es_superusuario = 1) ORDER BY u.nombre, u.email`,
    )
  ).map((d) => ({
    email: String(d['email']),
    nombre: String(d['nombre'] ?? ''),
    rol: String(d['rol']),
    activo: d['activo'] === null ? false : Boolean(d['activo']),
    por_correo: d['por_correo'] === null ? true : Boolean(d['por_correo']),
    por_push: d['por_push'] === null ? true : Boolean(d['por_push']),
    reglas_suscritas: reglas.map((r) => r.id_regla).filter((id) => !noQuiere.has(`${String(d['email']).toLowerCase()}|${id}`)),
  }));
  return { reglas, destinatarios, formularios: await formulariosConCampos() };
}

export interface EntradaRegla {
  id_regla: number | null;
  nombre: string;
  id_formulario: string;
  combinador: 'Y' | 'O';
  condiciones: CondicionRegla[];
  activa: boolean;
}
const MAX_CONDICIONES = 6;
export function leerEntradaRegla(c: unknown): EntradaRegla | null {
  if (typeof c !== 'object' || c === null) return null;
  const o = c as Record<string, unknown>;
  const id = o['id_regla'];
  const nombre = o['nombre'];
  const f = o['id_formulario'];
  const comb = o['combinador'];
  const cs = o['condiciones'];
  if (id !== null && id !== undefined && (typeof id !== 'number' || !Number.isInteger(id) || id < 1)) return null;
  if (typeof nombre !== 'string' || nombre.trim().length < 1 || nombre.length > 100) return null;
  if (typeof f !== 'string' || f.length < 1 || f.length > 50) return null;
  if (comb !== 'Y' && comb !== 'O') return null;
  if (!Array.isArray(cs) || cs.length < 1 || cs.length > MAX_CONDICIONES) return null;
  const condiciones: CondicionRegla[] = [];
  for (const x of cs) {
    if (typeof x !== 'object' || x === null) return null;
    const k = x as Record<string, unknown>;
    const campo = k['campo'];
    const op = k['operador'];
    if (campo !== 'densidad' && campo !== 'especie') return null;
    if (typeof op !== 'string' || !(OPERADORES as readonly string[]).includes(op)) return null;
    if (campo === 'especie') {
      const t = k['valor_texto'];
      if (op !== '=' || typeof t !== 'string' || t.length < 1 || t.length > 100) return null;
      condiciones.push({ campo, operador: '=', valor_numero: null, valor_texto: t });
    } else {
      const n = k['valor_numero'];
      if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > 1e9) return null;
      condiciones.push({ campo, operador: op as Operador, valor_numero: n, valor_texto: null });
    }
  }
  return { id_regla: (id as number | null | undefined) ?? null, nombre: nombre.trim(), id_formulario: f, combinador: comb, condiciones, activa: o['activa'] !== false };
}

/** Crea o actualiza una regla con sus condiciones. 404 si el formulario no existe o no admite esas condiciones. */
export async function guardarRegla(e: EntradaRegla): Promise<{ tipo: 'ok'; id_regla: number } | { tipo: 'no_encontrada' }> {
  const forms = await formulariosConCampos();
  const f = forms.find((x) => x.id_formulario === e.id_formulario);
  if (!f) return { tipo: 'no_encontrada' };
  for (const c of e.condiciones) {
    if (c.campo === 'densidad' && !f.densidad) return { tipo: 'no_encontrada' };
    if (c.campo === 'especie' && !f.especies.some((s) => s.codigo === c.valor_texto)) return { tipo: 'no_encontrada' };
  }
  let id = e.id_regla;
  if (id === null) {
    const r = await consultar<{ id: number }>(
      `INSERT INTO dbo.alertas_reglas (nombre, id_formulario, combinador, activa) VALUES (@n, @f, @c, @a);
       SELECT CAST(SCOPE_IDENTITY() AS int) AS id;`,
      { n: e.nombre, f: e.id_formulario, c: e.combinador, a: e.activa },
    );
    id = r[0]?.id ?? 0;
  } else {
    const r = await consultar<{ n: number }>(
      `UPDATE dbo.alertas_reglas SET nombre = @n, id_formulario = @f, combinador = @c, activa = @a
        WHERE id_regla = @id AND eliminada_en IS NULL; SELECT @@ROWCOUNT AS n;`,
      { id, n: e.nombre, f: e.id_formulario, c: e.combinador, a: e.activa },
    );
    if ((r[0]?.n ?? 0) === 0) return { tipo: 'no_encontrada' };
  }
  const params: Record<string, string | number | null> = { id };
  const inserts = e.condiciones.map((c, i) => {
    params[`c${i}`] = c.campo;
    params[`o${i}`] = c.operador;
    params[`n${i}`] = c.valor_numero;
    params[`t${i}`] = c.valor_texto;
    return `INSERT INTO dbo.alertas_condiciones (id_regla, orden, campo, operador, valor_numero, valor_texto) VALUES (@id, ${i + 1}, @c${i}, @o${i}, @n${i}, @t${i});`;
  });
  await consultar(`DELETE FROM dbo.alertas_condiciones WHERE id_regla = @id; ${inserts.join(' ')}`, params);
  return { tipo: 'ok', id_regla: id };
}

export async function borrarRegla(id: number): Promise<void> {
  await consultar(`UPDATE dbo.alertas_reglas SET eliminada_en = SYSUTCDATETIME(), activa = 0 WHERE id_regla = @id AND eliminada_en IS NULL`, { id });
}

export interface EntradaDestinatario {
  email: string;
  activo: boolean;
  por_correo: boolean;
  por_push: boolean;
  /** Si viene, sustituye las reglas a las que está suscrito; si no, no se tocan. */
  reglas_suscritas: number[] | null;
}
export function leerEntradaDestinatario(c: unknown): EntradaDestinatario | null {
  if (typeof c !== 'object' || c === null) return null;
  const o = c as Record<string, unknown>;
  const e = o['email'];
  if (typeof e !== 'string' || e.length < 3 || e.length > 320 || !e.includes('@')) return null;
  for (const k of ['activo', 'por_correo', 'por_push']) if (typeof o[k] !== 'boolean') return null;
  let suscritas: number[] | null = null;
  if (o['reglas_suscritas'] !== undefined) {
    const r = o['reglas_suscritas'];
    if (!Array.isArray(r) || r.length > 500 || !r.every((x) => Number.isInteger(x) && x > 0)) return null;
    suscritas = r as number[];
  }
  return { email: e.toLowerCase(), activo: o['activo'] as boolean, por_correo: o['por_correo'] as boolean, por_push: o['por_push'] as boolean, reglas_suscritas: suscritas };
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
  if (e.reglas_suscritas !== null) {
    // Se guardan las exclusiones: todas las reglas vivas menos las marcadas
    const params: Record<string, string | number> = { e: e.email };
    const ids = e.reglas_suscritas.map((id, i) => {
      params[`r${i}`] = id;
      return `@r${i}`;
    });
    await consultar(
      `DELETE FROM dbo.alertas_destinatarios_excluidas WHERE email = @e;
       INSERT INTO dbo.alertas_destinatarios_excluidas (email, id_regla)
         SELECT @e, id_regla FROM dbo.alertas_reglas WHERE eliminada_en IS NULL${ids.length ? ` AND id_regla NOT IN (${ids.join(',')})` : ''};`,
      params,
    );
  }
  return { tipo: 'ok' };
}
