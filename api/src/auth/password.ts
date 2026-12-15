import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/**
 * Huella de contraseña con scrypt (de Node, sin dependencias). Formato: `scrypt$N$r$p$sal$huella` (base64).
 * Los parámetros van en la propia huella: se pueden subir en el futuro sin romper las contraseñas ya guardadas.
 */
const N = 16384;
const R = 8;
const P = 1;
const LARGO = 64;
const MAX_MEMORIA = 64 * 1024 * 1024;

const derivar = (clave: string, sal: Buffer, n: number, r: number, p: number): Promise<Buffer> =>
  new Promise((ok, ko) => {
    const o: ScryptOptions = { N: n, r, p, maxmem: MAX_MEMORIA };
    scrypt(clave.normalize('NFKC'), sal, LARGO, o, (e, k) => (e ? ko(e) : ok(k)));
  });

export async function huellaDe(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const h = await derivar(clave, sal, N, R, P);
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${h.toString('base64')}`;
}

export async function verificarClave(clave: string, huella: string): Promise<boolean> {
  const t = huella.split('$');
  if (t.length !== 6 || t[0] !== 'scrypt') return false;
  const [n, r, p] = [Number(t[1]), Number(t[2]), Number(t[3])] as [number, number, number];
  if (![n, r, p].every((x) => Number.isInteger(x) && x > 0 && x <= 1 << 20)) return false;
  try {
    const esperada = Buffer.from(t[5] as string, 'base64');
    const h = await derivar(clave, Buffer.from(t[4] as string, 'base64'), n, r, p);
    return h.length === esperada.length && timingSafeEqual(h, esperada);
  } catch {
    return false;
  }
}

/** Huella válida pero de una contraseña que nadie conoce: se usa para tardar lo mismo cuando el usuario no existe. */
export const HUELLA_FALSA = `scrypt$${N}$${R}$${P}$AAAAAAAAAAAAAAAAAAAAAA==$${Buffer.alloc(LARGO).toString('base64')}`;

export const LARGO_MIN_CLAVE = 10;
export const LARGO_MAX_CLAVE = 200;
export const claveValida = (c: unknown): c is string => typeof c === 'string' && c.length >= LARGO_MIN_CLAVE && c.length <= LARGO_MAX_CLAVE;
