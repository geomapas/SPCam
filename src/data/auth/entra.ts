import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import cfg from '@/config.nube.json';
import { ErrorRed, http } from '@/data/api/http';
import { db } from '@/data/local/db';

/**
 * Inicio de sesión con Microsoft Entra ID: flujo «código de autorización + PKCE» (sin secreto de cliente).
 *  - Web (gestor y vista previa): redirección en la misma pestaña; vuelve a la misma dirección con ?code=…
 *  - Móvil: navegador del sistema; vuelve por el enlace spcam://auth (appUrlOpen).
 * Los tokens se guardan en el dispositivo; el servidor valida SIEMPRE el token en cada petición.
 */

export const loginConfigurado = Boolean(cfg.clientId) && Boolean(cfg.tenantId);
export const URL_API = cfg.apiUrl.replace(/\/$/, '');

const AUTORIDAD = `https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0`;
const SCOPES = `api://${cfg.clientId}/acceso offline_access openid profile`;
const CLAVE_PENDIENTE = 'spcam.login.pendiente';
const CLAVE_TOKENS = 'auth.tokens';

export class SinSesion extends Error {
  constructor() {
    super('sin_sesion');
    this.name = 'SinSesion';
  }
}
export class ErrorLogin extends Error {
  constructor() {
    super('error_login');
    this.name = 'ErrorLogin';
  }
}

interface Tokens {
  access: string;
  refresh: string;
  /** Instante de caducidad del token de acceso (ms). */
  expira: number;
}

const nativo = (): boolean => Capacitor.isNativePlatform();

/** Dirección de retorno: la de la propia página en web (debe estar registrada en Entra) o spcam://auth en el móvil. */
function direccionRetorno(): string {
  if (nativo()) return cfg.redirectNativo;
  const u = new URL(location.href);
  return u.origin + u.pathname.replace(/index\.html$/, '');
}

// ── PKCE ──────────────────────────────────────────────────────────────────
function base64url(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const aleatorio = (n: number): string => base64url(crypto.getRandomValues(new Uint8Array(n)));

async function desafio(verificador: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador));
  return base64url(new Uint8Array(hash));
}

// ── Tokens guardados ──────────────────────────────────────────────────────
async function leerTokens(): Promise<Tokens | null> {
  const f = await db.preferencias.get(CLAVE_TOKENS);
  return (f?.valor as Tokens | undefined) ?? null;
}
async function guardarTokens(t: Tokens): Promise<void> {
  await db.preferencias.put({ clave: CLAVE_TOKENS, valor: t });
}
export async function borrarTokens(): Promise<void> {
  await db.preferencias.delete(CLAVE_TOKENS);
}
export async function hayTokens(): Promise<boolean> {
  return (await leerTokens()) !== null;
}

// ── Inicio de sesión ──────────────────────────────────────────────────────
export async function iniciarLogin(): Promise<void> {
  const verificador = aleatorio(48);
  const state = aleatorio(24);
  const redirect = direccionRetorno();
  localStorage.setItem(CLAVE_PENDIENTE, JSON.stringify({ state, verificador, redirect }));
  const p = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    redirect_uri: redirect,
    response_mode: 'query',
    scope: SCOPES,
    state,
    code_challenge: await desafio(verificador),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  const url = `${AUTORIDAD}/authorize?${p.toString()}`;
  if (nativo()) await Browser.open({ url });
  else location.assign(url);
}

interface RespuestaToken {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
}

function tokensDe(r: RespuestaToken, refreshPrevio?: string): Tokens {
  if (!r.access_token) throw new ErrorLogin();
  return {
    access: r.access_token,
    refresh: r.refresh_token ?? refreshPrevio ?? '',
    expira: Date.now() + (r.expires_in ?? 3600) * 1000,
  };
}

/** Procesa la dirección a la que vuelve Entra. Devuelve false si no era un retorno de login. */
export async function procesarRetorno(direccion: string): Promise<boolean> {
  const u = new URL(direccion);
  const code = u.searchParams.get('code');
  const state = u.searchParams.get('state');
  const hayError = u.searchParams.has('error');
  if (!code && !hayError) return false;

  const pendiente = JSON.parse(localStorage.getItem(CLAVE_PENDIENTE) ?? 'null') as {
    state: string;
    verificador: string;
    redirect: string;
  } | null;
  localStorage.removeItem(CLAVE_PENDIENTE);
  if (hayError || !code || !pendiente || pendiente.state !== state) throw new ErrorLogin();

  const r = await http('POST', `${AUTORIDAD}/token`, {
    formulario: {
      client_id: cfg.clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: pendiente.redirect,
      code_verifier: pendiente.verificador,
      scope: SCOPES,
    },
  });
  if (r.status !== 200) throw new ErrorLogin();
  await guardarTokens(tokensDe(r.datos as RespuestaToken));
  return true;
}

/** Web: si la página se abrió al volver de Entra, completa el login y limpia la dirección. */
export async function procesarRetornoWeb(): Promise<boolean> {
  if (nativo() || !(location.search.includes('code=') || location.search.includes('error='))) return false;
  const direccion = location.href;
  history.replaceState(null, '', direccionRetorno());
  return procesarRetorno(direccion);
}

/** Móvil: el sistema devuelve el control a la app con spcam://auth?code=… (también si la app estaba cerrada). */
export function escucharRetornoNativo(alRecibir: (direccion: string) => void): void {
  if (!nativo()) return;
  const esNuestra = (d: string): boolean => d.startsWith(cfg.redirectNativo);
  void App.addListener('appUrlOpen', (e) => {
    if (esNuestra(e.url)) {
      void Browser.close().catch(() => undefined);
      alRecibir(e.url);
    }
  });
  void App.getLaunchUrl().then((l) => {
    if (l?.url && esNuestra(l.url)) alRecibir(l.url);
  });
}

// ── Token de acceso para llamar a la API ─────────────────────────────────
let refrescando: Promise<Tokens> | null = null;

async function refrescar(t: Tokens): Promise<Tokens> {
  if (!t.refresh) {
    await borrarTokens();
    throw new SinSesion();
  }
  const r = await http('POST', `${AUTORIDAD}/token`, {
    formulario: { client_id: cfg.clientId, grant_type: 'refresh_token', refresh_token: t.refresh, scope: SCOPES },
  });
  if (r.status === 200) {
    const nuevos = tokensDe(r.datos as RespuestaToken, t.refresh);
    await guardarTokens(nuevos);
    return nuevos;
  }
  if (r.status === 400 || r.status === 401) {
    // refresco caducado o revocado: hay que volver a entrar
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
