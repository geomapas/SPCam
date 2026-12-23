import { apiGet, ErrorRed, SinAcceso, SinSesion } from '@/data/api/cliente';
import { borrarTokens, cerrarEnServidor, hayTokens, loginConfigurado } from '@/data/auth/login';
export { ErrorCredenciales, iniciarSesion, loginConfigurado } from '@/data/auth/login';
export { borrarTokens };
import { db } from '@/data/local/db';
import { actualizarUsuarioDeAcceso, borrarAcceso, comprobarAcceso, leerAcceso } from '@/data/auth/accesoLocal';
import { fijarCuenta } from '@/data/auth/login';
import { fijarPropietario } from '@/data/local/propietario';
import { fijarPerfil, fijarPermisosServidor, type Perfil } from './permisos';

/**
 * Sesión del usuario. La identidad (correo y contraseña) la valida el servidor; aquí solo se guarda una copia
 * (nombre, rol, permisos) para poder trabajar SIN conexión. Se vuelve a pedir al servidor cada vez que hay cobertura.
 * Sin login configurado (config.nube.json sin apiUrl) la app arranca en modo desarrollo.
 */
export interface Usuario {
  email: string;
  nombre: string;
  rol: Perfil;
  esSuperusuario: boolean;
  permisos: string[];
  /** Código de 3 caracteres para el nombre del punto; null/ausente = sin asignar. */
  codigo?: string | null;
}

const CLAVE = 'sesion.usuario';
const PROVISIONAL: Usuario = { email: '', nombre: 'Usuario de prueba', rol: 'tecnico', esSuperusuario: false, permisos: [] };
let actual: Usuario | null = null;

export function usuarioActual(): Usuario {
  return actual ?? PROVISIONAL;
}

function aplicar(u: Usuario): void {
  actual = u;
  fijarPerfil(u.rol);
  fijarPermisosServidor(u.permisos);
}

/** Respuesta de GET /api/yo (nombres del servidor). */
interface RespuestaYo {
  email: string;
  nombre: string | null;
  rol: Perfil;
  es_superusuario: boolean;
  permisos: string[];
  codigo?: string | null;
}

/** Con login configurado, mientras no haya sesión no se permite nada. */
export function bloquearHastaEntrar(): void {
  if (loginConfigurado) fijarPermisosServidor([]);
}

/** Recupera la copia guardada de la sesión (funciona sin conexión). false = hay que entrar. */
export async function recuperarSesion(): Promise<boolean> {
  const guardado = (await db.preferencias.get(CLAVE))?.valor as Usuario | undefined;
  if (!guardado) return false;
  fijarCuenta(guardado.email);
  if (!(await hayTokens())) return false;
  aplicar(guardado);
  await fijarPropietario(guardado.email);
  return true;
}

/** Entra con un usuario ya guardado en el dispositivo (sin conexión o con huella). */
async function entrarCon(u: Usuario): Promise<void> {
  fijarCuenta(u.email);
  await db.preferencias.put({ clave: CLAVE, valor: u });
  aplicar(u);
  await fijarPropietario(u.email);
}
export async function entrarSinConexion(correo: string, password: string): Promise<boolean> {
  const u = await comprobarAcceso(correo, password);
  if (u) await entrarCon(u);
  return u !== null;
}
export async function entrarConHuella(correo: string): Promise<boolean> {
  const a = await leerAcceso(correo);
  if (a) await entrarCon(a.usuario);
  return a !== undefined;
}

export type ResultadoPerfil = 'ok' | 'sin_acceso' | 'sin_sesion' | 'sin_conexion' | 'error';

/** Pide al servidor quién soy y qué permisos tengo, y guarda la copia local. */
export async function refrescarUsuario(): Promise<ResultadoPerfil> {
  try {
    const yo = await apiGet<RespuestaYo>('/yo');
    const u: Usuario = {
      email: yo.email,
      nombre: yo.nombre || yo.email,
      rol: yo.rol,
      esSuperusuario: yo.es_superusuario,
      permisos: yo.permisos,
      codigo: yo.codigo ?? null,
    };
    await db.preferencias.put({ clave: CLAVE, valor: u });
    await actualizarUsuarioDeAcceso(u);
    aplicar(u);
    await fijarPropietario(u.email);
    return 'ok';
  } catch (e) {
    if (e instanceof SinAcceso) return 'sin_acceso';
    if (e instanceof SinSesion) return 'sin_sesion';
    if (e instanceof ErrorRed) return 'sin_conexion';
    return 'error';
  }
}

/** Cierra la sesión: borra los tokens y la copia del usuario. Los datos de trabajo (recorridos, capas) se conservan. */
export async function cerrarSesion(): Promise<void> {
  await cerrarEnServidor();
  await borrarTokens();
  await db.preferencias.delete(CLAVE);
  if (actual) await borrarAcceso(actual.email);
  actual = null;
  bloquearHastaEntrar();
}
