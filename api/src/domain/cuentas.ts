import { createHash, randomBytes } from 'node:crypto';
import { emitirAcceso, normalizarCorreo, VIDA_ACCESO_S } from '../auth/token';
import { claveValida, huellaDe, HUELLA_FALSA, LARGO_MAX_CLAVE, verificarClave } from '../auth/password';
import { consultar } from '../data/sql';
import type { UsuarioActual } from './usuarios';

/**
 * Cuentas: inicio de sesión (correo + contraseña), renovación del acceso y gestión de usuarios (solo superusuario).
 * Nunca se guarda ni se registra una contraseña; en la base solo hay su huella scrypt. Los errores de acceso son siempre
 * los mismos (no se distingue «no existe» de «contraseña mala» ni de «bloqueado»).
 */
const VIDA_REFRESCO_DIAS = 90;
const INTENTOS_MAX = 5;
const BLOQUEO_MIN = 15;

export const ROLES = ['tecnico', 'colaborador', 'gestor'] as const;
export type RolCuenta = (typeof ROLES)[number];

export const ENTIDADES = ['JCCM', 'GEACAM', 'EXTERNO'] as const;
export type Entidad = (typeof ENTIDADES)[number];
const entidadValida = (e: unknown): e is Entidad => typeof e === 'string' && (ENTIDADES as readonly string[]).includes(e);

/** Código de usuario: 3 caracteres A-Z o 0-9 (se acepta en minúsculas y se guarda en mayúsculas). */
const normalizarCodigo = (c: string): string => c.trim().toUpperCase();
const codigoValido = (c: unknown): c is string => typeof c === 'string' && /^[A-Z0-9]{3}$/.test(normalizarCodigo(c));
async function codigoEnUso(codigo: string, salvoEmail: string): Promise<boolean> {
  return (await consultar(`SELECT 1 AS x FROM dbo.usuarios WHERE codigo = @codigo AND email <> @email AND eliminado_en IS NULL`, { codigo, email: salvoEmail })).length > 0;
}

export interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

const huellaToken = (t: string): string => createHash('sha256').update(t).digest('hex');
const correoValido = (e: unknown): e is string => typeof e === 'string' && e.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export async function iniciarSesion(correo: unknown, clave: unknown, log: (m: string) => void): Promise<Tokens | null> {
  if (typeof correo !== 'string' || typeof clave !== 'string' || correo.length > 320 || clave.length > LARGO_MAX_CLAVE) return null;
  const email = normalizarCorreo(correo);
  const f = (
    await consultar<{ password_hash: string | null; activo: boolean; bloqueado: number }>(
      `SELECT password_hash, activo, CASE WHEN bloqueado_hasta IS NOT NULL AND bloqueado_hasta > SYSUTCDATETIME() THEN 1 ELSE 0 END AS bloqueado
         FROM dbo.usuarios WHERE email = @email AND eliminado_en IS NULL`,
      { email },
    )
  )[0];
  // siempre se calcula una huella, exista o no el usuario, para que el tiempo no delate cuentas
  const correcta = await verificarClave(clave, f?.password_hash ?? HUELLA_FALSA);
  if (!f || !f.password_hash || !f.activo || f.bloqueado) {
    log(`Acceso rechazado (${!f ? 'usuario desconocido' : f.bloqueado ? 'bloqueado' : 'inactivo o sin contraseña'}): ${email}`);
    return null;
  }
  if (!correcta) {
    await consultar(
      `UPDATE dbo.usuarios
          SET bloqueado_hasta = CASE WHEN intentos_fallidos + 1 >= ${INTENTOS_MAX} THEN DATEADD(MINUTE, ${BLOQUEO_MIN}, SYSUTCDATETIME()) ELSE bloqueado_hasta END,
              intentos_fallidos = CASE WHEN intentos_fallidos + 1 >= ${INTENTOS_MAX} THEN 0 ELSE intentos_fallidos + 1 END
        WHERE email = @email`,
      { email },
    );
    log(`Contraseña incorrecta: ${email}`);
    return null;
  }
  const refresco = randomBytes(32).toString('base64url');
  await consultar(
    `UPDATE dbo.usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE email = @email;
     DELETE FROM dbo.sesiones WHERE email = @email AND (caduca_en < SYSUTCDATETIME() OR revocada_en IS NOT NULL);
     INSERT INTO dbo.sesiones (email, token_hash, caduca_en) VALUES (@email, @hash, DATEADD(DAY, ${VIDA_REFRESCO_DIAS}, SYSUTCDATETIME()));`,
    { email, hash: huellaToken(refresco) },
  );
  return { access_token: await emitirAcceso(email), refresh_token: refresco, expires_in: VIDA_ACCESO_S };
}

/** Cambia un refresh token válido por un acceso nuevo. null = hay que volver a entrar con la contraseña. */
export async function renovarAcceso(refresco: unknown): Promise<Tokens | null> {
  if (typeof refresco !== 'string' || refresco.length < 20 || refresco.length > 200) return null;
  const f = (
    await consultar<{ email: string }>(
      `SELECT s.email FROM dbo.sesiones s JOIN dbo.usuarios u ON u.email = s.email
        WHERE s.token_hash = @hash AND s.revocada_en IS NULL AND s.caduca_en > SYSUTCDATETIME() AND u.activo = 1 AND u.eliminado_en IS NULL`,
      { hash: huellaToken(refresco) },
    )
  )[0];
  if (!f) return null;
  return { access_token: await emitirAcceso(f.email), refresh_token: refresco, expires_in: VIDA_ACCESO_S };
}

export async function cerrarSesionServidor(refresco: unknown): Promise<void> {
  if (typeof refresco !== 'string' || refresco.length > 200) return;
  await consultar(`UPDATE dbo.sesiones SET revocada_en = SYSUTCDATETIME() WHERE token_hash = @hash AND revocada_en IS NULL`, { hash: huellaToken(refresco) });
}

// ───────────────────────── Gestión de usuarios (solo superusuario) ─────────────────────────
export interface UsuarioGestion {
  email: string;
  nombre: string;
  rol: string;
  /** Dato informativo (JCCM, GEACAM, EXTERNO); null = sin indicar. */
  entidad: string | null;
  /** Código de 3 caracteres para el nombre del punto; null = sin asignar. */
  codigo: string | null;
  es_superusuario: boolean;
  activo: boolean;
  tiene_password: boolean;
  creado_en: string;
}

export async function listarUsuarios(): Promise<UsuarioGestion[]> {
  const f = await consultar<{
    email: string;
    nombre: string;
    rol_codigo: string;
    entidad: string | null;
    codigo: string | null;
    es_superusuario: boolean;
    activo: boolean;
    tiene_password: number;
    creado_en: Date;
  }>(
    `SELECT email, nombre, rol_codigo, entidad, codigo, es_superusuario, activo, CASE WHEN password_hash IS NULL THEN 0 ELSE 1 END AS tiene_password, creado_en
       FROM dbo.usuarios WHERE eliminado_en IS NULL ORDER BY es_superusuario DESC, nombre`,
    {},
  );
  return f.map((x) => ({
    email: x.email,
    nombre: x.nombre,
    rol: x.rol_codigo,
    entidad: x.entidad,
    codigo: x.codigo,
    es_superusuario: Boolean(x.es_superusuario),
    activo: Boolean(x.activo),
    tiene_password: Boolean(x.tiene_password),
    creado_en: new Date(`${new Date(x.creado_en).toISOString().slice(0, -1)}Z`).toISOString(),
  }));
}

const rolValido = (r: unknown): r is RolCuenta => typeof r === 'string' && (ROLES as readonly string[]).includes(r);
const nombreValido = (n: unknown): n is string => typeof n === 'string' && n.trim().length >= 1 && n.trim().length <= 150;

export async function crearUsuario(cuerpo: unknown): Promise<'ok' | 'invalido' | 'existe'> {
  const o = cuerpo && typeof cuerpo === 'object' ? (cuerpo as Record<string, unknown>) : {};
  if (!correoValido(o['email']) || !nombreValido(o['nombre']) || !rolValido(o['rol']) || !claveValida(o['password'])) return 'invalido';
  if (o['entidad'] !== undefined && o['entidad'] !== null && !entidadValida(o['entidad'])) return 'invalido';
  if (o['codigo'] !== undefined && o['codigo'] !== null && !codigoValido(o['codigo'])) return 'invalido';
  const superU = o['es_superusuario'] === true;
  if (o['es_superusuario'] !== undefined && typeof o['es_superusuario'] !== 'boolean') return 'invalido';
  if (superU && o['rol'] !== 'gestor') return 'invalido'; // «gestor superusuario» = rol gestor + superusuario
  const email = normalizarCorreo(o['email']);
  if ((await consultar(`SELECT 1 AS x FROM dbo.usuarios WHERE email = @email`, { email })).length > 0) return 'existe';
  const codigo = typeof o['codigo'] === 'string' ? normalizarCodigo(o['codigo']) : null;
  if (codigo && (await codigoEnUso(codigo, email))) return 'existe';
  await consultar(
    `INSERT INTO dbo.usuarios (email, nombre, rol_codigo, entidad, codigo, es_superusuario, activo, password_hash) VALUES (@email, @nombre, @rol, @entidad, @codigo, @super, 1, @huella)`,
    { email, nombre: o['nombre'].trim(), rol: o['rol'], entidad: (o['entidad'] as string | null | undefined) ?? null, codigo, super: superU, huella: await huellaDe(o['password']) },
  );
  return 'ok';
}

/**
 * Cambia nombre, rol, superusuario, activo y/o contraseña. Cada uno puede hacerlo con los demás (incluidos otros superusuarios),
 * pero NUNCA con su propia cuenta en rol, superusuario o activo (así siempre queda al menos un superusuario: el que actúa).
 * «Superusuario» exige rol gestor. Cambiar la contraseña o desactivar cierra sus sesiones.
 */
export async function actualizarUsuario(actor: UsuarioActual, correo: string, cuerpo: unknown): Promise<'ok' | 'invalido' | 'no_encontrado' | 'prohibido' | 'existe'> {
  const o = cuerpo && typeof cuerpo === 'object' ? (cuerpo as Record<string, unknown>) : null;
  if (!o) return 'invalido';
  const email = normalizarCorreo(correo);
  const objetivo = (
    await consultar<{ es_superusuario: boolean; rol_codigo: string }>(
      `SELECT es_superusuario, rol_codigo FROM dbo.usuarios WHERE email = @email AND eliminado_en IS NULL`,
      { email },
    )
  )[0];
  if (!objetivo) return 'no_encontrado';
  const esSuper = Boolean(objetivo.es_superusuario);
  const propio = email === actor.email;

  const sets: string[] = [];
  const p: Record<string, string | number | boolean | null> = { email };
  if (o['nombre'] !== undefined) {
    if (!nombreValido(o['nombre'])) return 'invalido';
    sets.push('nombre = @nombre');
    p['nombre'] = o['nombre'].trim();
  }
  if (o['entidad'] !== undefined) {
    if (o['entidad'] !== null && !entidadValida(o['entidad'])) return 'invalido';
    sets.push('entidad = @entidad');
    p['entidad'] = o['entidad'];
  }
  if (o['codigo'] !== undefined) {
    if (o['codigo'] !== null && !codigoValido(o['codigo'])) return 'invalido';
    const codigo = o['codigo'] === null ? null : normalizarCodigo(o['codigo'] as string);
    if (codigo && (await codigoEnUso(codigo, email))) return 'existe';
    sets.push('codigo = @codigo');
    p['codigo'] = codigo;
  }
  let rolFinal = objetivo.rol_codigo;
  if (o['rol'] !== undefined) {
    if (!rolValido(o['rol'])) return 'invalido';
    if (propio && o['rol'] !== objetivo.rol_codigo) return 'prohibido';
    sets.push('rol_codigo = @rol');
    p['rol'] = o['rol'];
    rolFinal = o['rol'];
  }
  let superFinal = esSuper;
  if (o['es_superusuario'] !== undefined) {
    if (typeof o['es_superusuario'] !== 'boolean') return 'invalido';
    if (propio && o['es_superusuario'] !== esSuper) return 'prohibido';
    sets.push('es_superusuario = @super');
    p['super'] = o['es_superusuario'];
    superFinal = o['es_superusuario'];
  }
  if (superFinal && rolFinal !== 'gestor') return 'invalido'; // superusuario = rol gestor
  if (o['activo'] !== undefined) {
    if (typeof o['activo'] !== 'boolean') return 'invalido';
    if (propio && o['activo'] === false) return 'prohibido';
    sets.push('activo = @activo');
    p['activo'] = o['activo'];
  }
  let revocar = o['activo'] === false;
  if (o['password'] !== undefined) {
    if (!claveValida(o['password'])) return 'invalido';
    sets.push('password_hash = @huella', 'intentos_fallidos = 0', 'bloqueado_hasta = NULL');
    p['huella'] = await huellaDe(o['password']);
    revocar = true;
  }
  if (sets.length === 0) return 'invalido';
  await consultar(
    `UPDATE dbo.usuarios SET ${sets.join(', ')}, actualizado_en = SYSUTCDATETIME() WHERE email = @email;
     ${revocar ? 'UPDATE dbo.sesiones SET revocada_en = SYSUTCDATETIME() WHERE email = @email AND revocada_en IS NULL;' : ''}`,
    p,
  );
  return 'ok';
}
