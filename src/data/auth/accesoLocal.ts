import { db } from '@/data/local/db';
import type { Usuario } from '@/domain/sesion';

/** Para entrar sin conexión: de la contraseña solo se guarda un hash PBKDF2 con sal, nunca la contraseña. */
interface Acceso {
  sal: Uint8Array;
  hash: string;
  usuario: Usuario;
}
const clave = (email: string) => `acceso:${email.trim().toLowerCase()}`;
const HUELLA = 'acceso.huella';

async function derivar(password: string, sal: Uint8Array): Promise<string> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal as BufferSource, iterations: 210_000 }, base, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function leerAcceso(email: string): Promise<Acceso | undefined> {
  return (await db.preferencias.get(clave(email)))?.valor as Acceso | undefined;
}
export async function guardarAcceso(password: string, usuario: Usuario): Promise<void> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  await db.preferencias.put({ clave: clave(usuario.email), valor: { sal, hash: await derivar(password, sal), usuario } });
}
/** Pone al día los permisos de la copia de acceso (la contraseña no cambia). Sin esto, entrar con huella o sin conexión usaría permisos viejos. */
export async function actualizarUsuarioDeAcceso(usuario: Usuario): Promise<void> {
  const a = await leerAcceso(usuario.email);
  if (a) await db.preferencias.put({ clave: clave(usuario.email), valor: { ...a, usuario } });
}
export async function comprobarAcceso(email: string, password: string): Promise<Usuario | null> {
  const a = await leerAcceso(email);
  return a && (await derivar(password, a.sal)) === a.hash ? a.usuario : null;
}
export async function borrarAcceso(email: string): Promise<void> {
  await db.preferencias.delete(clave(email));
  if ((await correoHuella()) === email.toLowerCase()) await fijarHuella(null);
}
/** Solo un usuario por dispositivo puede entrar con huella. */
export async function correoHuella(): Promise<string | null> {
  return ((await db.preferencias.get(HUELLA))?.valor as string | undefined) ?? null;
}
export async function fijarHuella(email: string | null): Promise<void> {
  if (email) await db.preferencias.put({ clave: HUELLA, valor: email.toLowerCase() });
  else await db.preferencias.delete(HUELLA);
}
