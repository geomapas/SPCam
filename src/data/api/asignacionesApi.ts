import { apiLlamar, ErrorApi, ErrorRed, SinAcceso, SinSesion } from './cliente';

/** Asignación de formularios a técnicos: GET y PUT /api/asignaciones (permiso «asignar_formularios»). */
export interface TablaAsignaciones {
  formularios: Array<{ id_formulario: string; nombre: string }>;
  usuarios: Array<{ email: string; nombre: string; rol: string }>;
  asignaciones: Array<{ id_formulario: string; email: string }>;
}

function traducir(e: unknown): Error {
  if (e instanceof SinSesion) return new Error('La sesión ha caducado. Vuelve a entrar.');
  if (e instanceof SinAcceso) return new Error('No tienes permiso para asignar formularios.');
  if (e instanceof ErrorRed) return new Error('Sin conexión con el servidor.');
  if (e instanceof ErrorApi) {
    if (e.status === 404) return new Error('El formulario o el usuario ya no existe. Recarga la tabla.');
    return new Error(`El servidor no pudo completar la acción (${e.status}).`);
  }
  return e instanceof Error ? e : new Error(String(e));
}

export async function cargarAsignaciones(): Promise<TablaAsignaciones> {
  try {
    return await apiLlamar<TablaAsignaciones>('GET', '/asignaciones', undefined, 30_000);
  } catch (e) {
    throw traducir(e);
  }
}

export async function fijarAsignacionNube(id_formulario: string, email: string, asignado: boolean): Promise<void> {
  try {
    await apiLlamar<unknown>('PUT', '/asignaciones', { id_formulario, email, asignado }, 30_000);
  } catch (e) {
    throw traducir(e);
  }
}
