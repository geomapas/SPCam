import { jwtVerify, SignJWT } from 'jose';
import { secretoJwt } from '../config';

export class ErrorAutenticacion extends Error {}

/** Token de acceso propio de SPCam (HS256, firmado con el secreto JWT_SECRET de la Function App). */
const EMISOR = 'spcam';
const AUDIENCIA = 'spcam-api';
export const VIDA_ACCESO_S = 60 * 60;

export const normalizarCorreo = (valor: string): string => valor.trim().toLowerCase();

const clave = (): Uint8Array => new TextEncoder().encode(secretoJwt());

export async function emitirAcceso(email: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(email)
    .setIssuer(EMISOR)
    .setAudience(AUDIENCIA)
    .setIssuedAt()
    .setExpirationTime(`${VIDA_ACCESO_S}s`)
    .sign(clave());
}

/** Valida firma, emisor, audiencia y caducidad. Devuelve el correo del usuario. */
export async function validarAcceso(token: string): Promise<string> {
  try {
    const { payload } = await jwtVerify(token, clave(), { algorithms: ['HS256'], issuer: EMISOR, audience: AUDIENCIA, clockTolerance: 30 });
    if (typeof payload.sub !== 'string' || !payload.sub) throw new ErrorAutenticacion('sin identidad');
    return payload.sub;
  } catch (e) {
    if (e instanceof ErrorAutenticacion) throw e;
    throw new ErrorAutenticacion('token no válido'); // el detalle no sale nunca al cliente
  }
}

/** Extrae y valida el token de la cabecera Authorization: Bearer … Devuelve el correo (en lista, por compatibilidad). */
export async function validarCabecera(cabecera: string | null): Promise<string[]> {
  const m = /^Bearer\s+(\S+)$/i.exec(cabecera ?? '');
  if (!m || !m[1]) throw new ErrorAutenticacion('sin token');
  return [await validarAcceso(m[1])];
}
