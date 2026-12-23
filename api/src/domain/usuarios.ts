import { consultar } from '../data/sql';

export interface UsuarioActual {
  email: string;
  nombre: string;
  rol: string;
  esSuperusuario: boolean;
  /** Código de 3 caracteres para el nombre del punto; null = sin asignar. */
  codigo: string | null;
  permisos: string[];
}

interface FilaUsuario {
  email: string;
  nombre: string;
  rol_codigo: string;
  es_superusuario: boolean;
  codigo: string | null;
}

/** ¿Tiene este permiso concedido? (el servidor lo comprueba siempre; ocultar botones no basta). */
export const tiene = (u: UsuarioActual, permiso: string): boolean => u.permisos.includes(permiso);

/** Busca al usuario activo cuyo correo coincide con alguno de los que lleva el token, con sus permisos concedidos. */
export async function buscarUsuario(candidatos: string[]): Promise<UsuarioActual | null> {
  const parametros: Record<string, string> = {};
  candidatos.forEach((c, i) => (parametros[`c${i}`] = c));
  const lista = candidatos.map((_, i) => `@c${i}`).join(', ');

  const filas = await consultar<FilaUsuario>(
    `SELECT TOP 1 email, nombre, rol_codigo, es_superusuario, codigo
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
  // El superusuario siempre tiene TODOS los permisos (se asigna por SQL, no desde la web).
  const todos = u.es_superusuario
    ? await consultar<{ permiso_codigo: string }>(`SELECT permiso_codigo FROM dbo.permisos ORDER BY permiso_codigo`, {})
    : permisos;
  return {
    email: u.email,
    nombre: u.nombre,
    rol: u.rol_codigo,
    esSuperusuario: Boolean(u.es_superusuario),
    codigo: u.codigo,
    permisos: todos.map((p) => p.permiso_codigo),
  };
}
