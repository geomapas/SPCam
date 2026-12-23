import { apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';

export type Entidad = 'JCCM' | 'GEACAM' | 'EXTERNO';

/** Gestión de usuarios (solo superusuario): GET/POST /api/usuarios y PUT /api/usuarios/{correo}. */
export interface UsuarioGestion {
  email: string;
  nombre: string;
  rol: 'tecnico' | 'colaborador' | 'gestor';
  /** Dato informativo; null = sin indicar */
  entidad: Entidad | null;
  /** 3 caracteres (A-Z, 0-9) para el nombre del punto; null = sin asignar */
  codigo: string | null;
  es_superusuario: boolean;
  activo: boolean;
  tiene_password: boolean;
  creado_en: string;
}
export type CambiosUsuario = Partial<{ nombre: string; rol: UsuarioGestion['rol']; entidad: Entidad | null; codigo: string | null; es_superusuario: boolean; activo: boolean; password: string }>;

function traducir(e: unknown): Error {
  if (e instanceof SinSesion) return new Error('La sesión ha caducado. Vuelve a entrar.');
  if (e instanceof SinAcceso) return new Error('No tienes permiso para gestionar usuarios.');
  if (e instanceof ErrorRed) return new Error('Sin conexión con el servidor.');
  if (e instanceof ErrorApi) {
    if (e.status === 409) return new Error('Ya existe un usuario con ese correo o con ese código.');
    if (e.status === 400) return new Error('Datos no válidos. Revisa el correo, que el código tenga 3 letras o números y que la contraseña tenga al menos 10 caracteres.');
    if (e.status === 403) return new Error('Esa acción no está permitida (no puedes cambiar el rol, el superusuario ni desactivar tu propia cuenta).');
    if (e.status === 404) return new Error('El usuario ya no existe.');
    return new Error(`El servidor no pudo completar la acción (${e.status}).`);
  }
  return e instanceof Error ? e : new Error(String(e));
}

export async function listarUsuariosNube(): Promise<UsuarioGestion[]> {
  try {
    return (await apiLlamar<{ usuarios: UsuarioGestion[] }>('GET', '/usuarios', undefined, 30_000)).usuarios;
  } catch (e) {
    throw traducir(e);
  }
}

export async function crearUsuarioNube(d: { email: string; nombre: string; rol: UsuarioGestion['rol']; entidad?: Entidad | null; codigo?: string | null; es_superusuario?: boolean; password: string }): Promise<void> {
  try {
    await apiLlamar<unknown>('POST', '/usuarios', d, 30_000);
  } catch (e) {
    throw traducir(e);
  }
}

export async function actualizarUsuarioNube(email: string, cambios: CambiosUsuario): Promise<void> {
  try {
    await apiLlamar<unknown>('PUT', `/usuarios/${encodeURIComponent(email)}`, cambios, 30_000);
  } catch (e) {
    throw traducir(e);
  }
}
