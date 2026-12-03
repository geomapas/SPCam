import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { config, SCOPE_API } from '../config';

export class ErrorAutenticacion extends Error {}

export interface OpcionesToken {
  tenantId: string;
  clientId: string;
  claves: JWTVerifyGetKey;
}

/**
 * Correo en minúsculas. Convierte al correo real:
 *  - invitado de Entra: nombre_dominio.com#EXT#@inquilino…
 *  - cuenta personal de Microsoft: live.com#nombre@dominio.com
 */
export function normalizarCorreo(valor: string): string {
  let v = valor.trim().toLowerCase();
  const i = v.indexOf('#ext#');
  if (i > 0) {
    v = v.slice(0, i);
    const k = v.lastIndexOf('_');
    if (k > 0) v = `${v.slice(0, k)}@${v.slice(k + 1)}`;
  } else if (v.includes('#') && v.includes('@')) {
    v = v.slice(v.lastIndexOf('#') + 1);
  }
  return v;
}

/**
 * Valida un token de acceso de Entra: firma, emisor (de NUESTRO inquilino), audiencia (esta API),
 * caducidad y permiso «acceso». Devuelve los correos candidatos que lleva el token.
 * Acepta tokens v1 y v2 (según la versión que configure el registro de app).
 */
export async function validarTokenCon(token: string, o: OpcionesToken): Promise<string[]> {
  try {
    const { payload } = await jwtVerify(token, o.claves, {
      algorithms: ['RS256'],
      issuer: [`https://login.microsoftonline.com/${o.tenantId}/v2.0`, `https://sts.windows.net/${o.tenantId}/`],
      audience: [o.clientId, `api://${o.clientId}`],
      clockTolerance: 60,
    });
    if (payload['tid'] !== o.tenantId) throw new ErrorAutenticacion('inquilino');
    const permisos = typeof payload['scp'] === 'string' ? payload['scp'].split(' ') : [];
    if (!permisos.includes(SCOPE_API)) throw new ErrorAutenticacion('permiso');
    const candidatos = ['preferred_username', 'upn', 'unique_name']
      .map((c) => payload[c])
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
      .map(normalizarCorreo);
    if (candidatos.length === 0) throw new ErrorAutenticacion('sin identidad');
    return [...new Set(candidatos)];
  } catch (e) {
    if (e instanceof ErrorAutenticacion) throw e;
    throw new ErrorAutenticacion('token no válido'); // el detalle no sale nunca al cliente
  }
}

let clavesEntra: JWTVerifyGetKey | null = null;

/** Extrae y valida el token de la cabecera Authorization: Bearer … */
export async function validarCabecera(cabecera: string | null): Promise<string[]> {
  const m = /^Bearer\s+(\S+)$/i.exec(cabecera ?? '');
  if (!m || !m[1]) throw new ErrorAutenticacion('sin token');
  const c = config();
  clavesEntra ??= createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${c.tenantId}/discovery/v2.0/keys`));
  return validarTokenCon(m[1], { tenantId: c.tenantId, clientId: c.clientId, claves: clavesEntra });
}
