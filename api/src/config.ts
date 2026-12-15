/**
 * Configuración de la API. Se lee de las variables de entorno de la Function App (nunca del código).
 * Se evalúa al usarla, no al arrancar: así /api/salud responde aunque falte alguna.
 */
export interface Configuracion {
  sqlServer: string;
  sqlDatabase: string;
}

function variable(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
}

export function config(): Configuracion {
  return {
    sqlServer: variable('SQL_SERVER'),
    sqlDatabase: variable('SQL_DATABASE'),
  };
}

/** Secreto con el que la API firma los tokens de acceso (variable JWT_SECRET, mínimo 32 caracteres). Nunca va en el código. */
export function secretoJwt(): string {
  const s = variable('JWT_SECRET');
  if (s.length < 32) throw new Error('JWT_SECRET debe tener al menos 32 caracteres');
  return s;
}

/** Cuenta de Storage (contenedor «capas», «fotos», «tracks»; tabla «posiciones»). Se lee al usarla. */
export function cuentaStorage(): string {
  return variable('STORAGE_ACCOUNT_NAME');
}
