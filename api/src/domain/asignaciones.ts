import { consultar } from '../data/sql';

/**
 * Asignación de formularios a técnicos (tabla SPCMTFOUSU). La usa la pestaña Gestión → «Formularios y técnicos» (permiso
 * «asignar_formularios»). Quitar una asignación NO borra las fichas que el técnico ya hizo: solo le quita el formulario de su lista
 * de «nuevas» (el servidor le deja de aceptar fichas nuevas de él; las ya enviadas se conservan, ver registros.ts).
 */
export interface FormularioAsignable {
  id_formulario: string;
  nombre: string;
}
export interface UsuarioAsignable {
  email: string;
  nombre: string;
  rol: string;
}
export interface Asignacion {
  id_formulario: string;
  email: string;
}
export interface TablaAsignaciones {
  formularios: FormularioAsignable[];
  usuarios: UsuarioAsignable[];
  asignaciones: Asignacion[];
}

/** Técnicos y colaboradores activos (el gestor no necesita asignación: puede crear con cualquier formulario). */
const ROLES_ASIGNABLES = ['tecnico', 'colaborador'];

export async function tablaAsignaciones(): Promise<TablaAsignaciones> {
  const formularios = await consultar<FormularioAsignable>(
    `SELECT id_formulario, nombre FROM dbo.SPCMTFORMU WHERE activo = 1 AND eliminado_en IS NULL ORDER BY nombre`,
  );
  const usuarios = await consultar<UsuarioAsignable>(
    `SELECT email, nombre, rol_codigo AS rol FROM dbo.usuarios
      WHERE activo = 1 AND eliminado_en IS NULL AND es_superusuario = 0 AND rol_codigo IN (${ROLES_ASIGNABLES.map((_, i) => `@r${i}`).join(',')})
      ORDER BY nombre, email`,
    Object.fromEntries(ROLES_ASIGNABLES.map((r, i) => [`r${i}`, r])),
  );
  const asignaciones = await consultar<Asignacion>(
    `SELECT a.id_formulario, a.email FROM dbo.SPCMTFOUSU a
       JOIN dbo.SPCMTFORMU f ON f.id_formulario = a.id_formulario AND f.activo = 1 AND f.eliminado_en IS NULL`,
  );
  return { formularios, usuarios, asignaciones };
}

export interface EntradaAsignacion {
  id_formulario: string;
  email: string;
  asignado: boolean;
}

/** Valida el cuerpo de PUT /api/asignaciones. */
export function leerEntradaAsignacion(c: unknown): EntradaAsignacion | null {
  if (typeof c !== 'object' || c === null) return null;
  const o = c as Record<string, unknown>;
  const f = o['id_formulario'];
  const e = o['email'];
  if (typeof f !== 'string' || f.length < 1 || f.length > 50) return null;
  if (typeof e !== 'string' || e.length < 3 || e.length > 320 || !e.includes('@')) return null;
  if (typeof o['asignado'] !== 'boolean') return null;
  return { id_formulario: f, email: e.trim().toLowerCase(), asignado: o['asignado'] };
}

export type ResultadoAsignacion = { tipo: 'ok' } | { tipo: 'no_encontrada' };

/** Asigna o quita un formulario a un usuario. Idempotente: repetirlo deja el mismo resultado. */
export async function fijarAsignacion(e: EntradaAsignacion): Promise<ResultadoAsignacion> {
  const f = await consultar<{ id_formulario: string }>(
    `SELECT id_formulario FROM dbo.SPCMTFORMU WHERE id_formulario = @f AND activo = 1 AND eliminado_en IS NULL`,
    { f: e.id_formulario },
  );
  const u = await consultar<{ email: string }>(
    `SELECT email FROM dbo.usuarios WHERE email = @e AND activo = 1 AND eliminado_en IS NULL`,
    { e: e.email },
  );
  if (!f[0] || !u[0]) return { tipo: 'no_encontrada' };
  if (e.asignado) {
    await consultar(
      `IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTFOUSU WHERE id_formulario = @f AND email = @e)
         INSERT INTO dbo.SPCMTFOUSU (id_formulario, email) VALUES (@f, @e)`,
      { f: f[0].id_formulario, e: u[0].email },
    );
  } else {
    await consultar(`DELETE FROM dbo.SPCMTFOUSU WHERE id_formulario = @f AND email = @e`, { f: f[0].id_formulario, e: u[0].email });
  }
  return { tipo: 'ok' };
}
