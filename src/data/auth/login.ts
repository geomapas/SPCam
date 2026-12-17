import cfg from '@/config.nube.json';
import { ErrorRed, http } from '@/data/api/http';
import { db } from '@/data/local/db';

/**
 * Inicio de sesión con correo y contraseña contra la propia API de SPCam (POST /auth/login).
 * La API devuelve un token de acceso (1 h) y uno de renovación (90 días) que se guardan en el dispositivo: la contraseña
 * NUNCA se guarda (para entrar sin conexión, solo un hash: accesoLocal.ts). El servidor valida el token de acceso en cada petición.
 */
export const loginConfigurado = Boolean(cfg.apiUrl);
export const URL_API = cfg.apiUrl.replace(/\/$/, '');

/** Cada usuario tiene sus propios tokens: así al entrar sin conexión nunca se envía con los de otro. */
let cuenta = '';
export function fijarCuenta(email: string): void {
  cuenta = email.trim().toLowerCase();
}
const claveTokens = (): string => `auth.sesion:${cuenta}`;

export class SinSesion extends Error {
  constructor() {
    super('sin_sesion');
    this.name = 'SinSesion';
  }
}
/** Correo o contraseña incorrectos (o cuenta bloqueada/desactivada: el servidor no lo distingue). */
export class ErrorCredenciales extends Error {
  constructor() {
    super('credenciales_incorrectas');
    this.name = 'ErrorCredenciales';
  }
}

interface Tokens {
  access: string;
  refresh: string;
  /** Instante de caducidad del token de acceso (ms). */
  expira: number;
}

interface RespuestaToken {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

async function leerTokens(): Promise<Tokens | null> {
  const f = await db.preferencias.get(claveTokens());
  return (f?.valor as Tokens | undefined) ?? null;
}
async function guardarTokens(t: Tokens): Promise<void> {
  await db.preferencias.put({ clave: claveTokens(), valor: t });
}
export async function borrarTokens(): Promise<void> {
  await db.preferencias.delete(claveTokens());
  await db.preferencias.delete('auth.tokens'); // restos del login anterior (Microsoft)
}
export async function hayTokens(): Promise<boolean> {
  return (await leerTokens()) !== null;
}

function tokensDe(r: RespuestaToken): Tokens {
  if (!r.access_token || !r.refresh_token) throw new ErrorRed();
  return { access: r.access_token, refresh: r.refresh_token, expira: Date.now() + (r.expires_in ?? 3600) * 1000 };
}

/** Entra con correo y contraseña. Lanza ErrorCredenciales o ErrorRed (sin conexión / servidor caído). */
export async function iniciarSesion(correo: string, clave: string): Promise<void> {
  fijarCuenta(correo);
  const r = await http('POST', `${URL_API}/auth/login`, { json: { email: correo.trim(), password: clave }, lecturaMs: 40_000 });
  if (r.status === 401) throw new ErrorCredenciales();
  if (r.status !== 200) throw new ErrorRed();
  await guardarTokens(tokensDe(r.datos as RespuestaToken));
}

/** Avisa al servidor de que este dispositivo cierra sesión (si no hay cobertura, no pasa nada: el token caduca solo). */
export async function cerrarEnServidor(): Promise<void> {
  const t = await leerTokens();
  if (!t) return;
  await Promise.race([
    http('POST', `${URL_API}/auth/logout`, { json: { refresh_token: t.refresh }, lecturaMs: 4000 }).catch(() => undefined),
    new Promise((ok) => setTimeout(ok, 4000)),
  ]);
}

// ── Token de acceso para llamar a la API ─────────────────────────────────
let refrescando: Promise<Tokens> | null = null;

async function refrescar(t: Tokens): Promise<Tokens> {
  const r = await http('POST', `${URL_API}/auth/refresh`, { json: { refresh_token: t.refresh } });
  if (r.status === 200) {
    const nuevos = tokensDe(r.datos as RespuestaToken);
    await guardarTokens(nuevos);
    return nuevos;
  }
  if (r.status === 400 || r.status === 401) {
    // renovación caducada o revocada (cambio de contraseña, usuario desactivado…): hay que volver a entrar
    await borrarTokens();
    throw new SinSesion();
  }
  throw new ErrorRed(); // fallo temporal del servidor: se conserva la sesión
}

/** Token de acceso válido (lo renueva si hace falta). SinSesion = hay que entrar de nuevo; ErrorRed = sin conexión. */
export async function tokenAcceso(): Promise<string> {
  const t = await leerTokens();
  if (!t) throw new SinSesion();
  if (t.expira - Date.now() > 60_000) return t.access;
  refrescando ??= refrescar(t).finally(() => {
    refrescando = null;
  });
  return (await refrescando).access;
}
