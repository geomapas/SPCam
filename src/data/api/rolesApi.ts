import { apiLlamar } from './cliente';

/** Permisos por rol (solo superusuario): GET/PUT /api/roles-permisos. */
export interface RolesYPermisos {
  roles: { codigo: string; nombre: string }[];
  /** Permisos concedidos a cada rol */
  concedidos: Record<string, string[]>;
}

export const leerRolesYPermisos = (): Promise<RolesYPermisos> => apiLlamar<RolesYPermisos>('GET', '/roles-permisos', undefined, 30_000);

export async function fijarPermisoRol(rol: string, permiso: string, concedido: boolean): Promise<void> {
  await apiLlamar<unknown>('PUT', '/roles-permisos', { rol, permiso, concedido }, 30_000);
}
