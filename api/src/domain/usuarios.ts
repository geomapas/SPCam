import { consultar } from '../data/sql';

export interface UsuarioActual {
  email: string;
  nombre: string;
  rol: string;
  esSuperusuario: boolean;
  permisos: string[];
}

interface FilaUsuario {
  email: string;
  nombre: string;
  rol_codigo: string;
  es_superusuario: boolean;
}

/** Busca al usuario activo cuyo correo coincide con alguno de los que lleva el token, con sus permisos concedidos. */
export async function buscarUsuario(candidatos: string[]): Promise<UsuarioActual | null> {
  const parametros: Record<string, string> = {};
  candidatos.forEach((c, i) => (parametros[`c${i}`] = c));
  const lista = candidatos.map((_, i) => `@c${i}`).join(', ');

  const filas = await consultar<FilaUsuario>(
    `SELECT TOP 1 email, nombre, rol_codigo, es_superusuario
       FROM dbo.usuarios
      WHERE activo = 1 AND eliminado_en IS NULL AND email IN (${lista})`,
    parametros,
  );
  const u = filas[0];
  if (!u) return null;

  const permisos = await consultar<{ permiso_codigo: string }>(
    `SELECT permiso_codigo FROM dbo.rol_permisos WHERE rol_codigo = @rol AND concedido = 1 ORDER BY permiso_codigo`,
    { rol: u.rol_codigo },
  );
  return {
    email: u.email,
    nombre: u.nombre,
    rol: u.rol_codigo,
    esSuperusuario: Boolean(u.es_superusuario),
    permisos: permisos.map((p) => p.permiso_codigo),
  };
}
