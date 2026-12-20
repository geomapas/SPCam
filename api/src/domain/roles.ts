import { consultar } from '../data/sql';

/** Permisos que NO se pueden dar a un rol: solo los tiene el superusuario (que se asigna por SQL). */
export const SOLO_SUPERUSUARIO: readonly string[] = ['gestionar_roles', 'ver_pestana_gestion', 'asignar_formularios', 'editar_formularios', 'gestionar_alertas'];

export interface RolesYPermisos {
  roles: { codigo: string; nombre: string }[];
  /** Permisos concedidos a cada rol: { tecnico: ['crear_controles', …], … } */
  concedidos: Record<string, string[]>;
}

export async function leerRolesYPermisos(): Promise<RolesYPermisos> {
  const roles = await consultar<{ rol_codigo: string; nombre: string }>(`SELECT rol_codigo, nombre FROM dbo.roles ORDER BY nombre`, {});
  const filas = await consultar<{ rol_codigo: string; permiso_codigo: string }>(
    `SELECT rol_codigo, permiso_codigo FROM dbo.rol_permisos WHERE concedido = 1`,
    {},
  );
  const concedidos: Record<string, string[]> = {};
  for (const r of roles) concedidos[r.rol_codigo] = [];
  for (const f of filas) (concedidos[f.rol_codigo] ??= []).push(f.permiso_codigo);
  return { roles: roles.map((r) => ({ codigo: r.rol_codigo, nombre: r.nombre })), concedidos };
}

/** Concede o quita un permiso a un rol. Idempotente. */
export async function fijarPermisoDeRol(rol: string, permiso: string, concedido: boolean): Promise<'ok' | 'no_encontrado' | 'bloqueado'> {
  if (concedido && SOLO_SUPERUSUARIO.includes(permiso)) return 'bloqueado';
  const existe = await consultar<{ n: number }>(
    `SELECT (SELECT COUNT(*) FROM dbo.roles WHERE rol_codigo = @rol) * (SELECT COUNT(*) FROM dbo.permisos WHERE permiso_codigo = @permiso) AS n`,
    { rol, permiso },
  );
  if (!existe[0] || Number(existe[0].n) === 0) return 'no_encontrado';
  await consultar(
    `MERGE dbo.rol_permisos AS d
       USING (SELECT @rol AS rol_codigo, @permiso AS permiso_codigo) AS o
          ON d.rol_codigo = o.rol_codigo AND d.permiso_codigo = o.permiso_codigo
      WHEN MATCHED THEN UPDATE SET concedido = @concedido
      WHEN NOT MATCHED THEN INSERT (rol_codigo, permiso_codigo, concedido) VALUES (@rol, @permiso, @concedido);`,
    { rol, permiso, concedido: concedido ? 1 : 0 },
  );
  return 'ok';
}
