/**
 * Configuración de la API. Se lee de las variables de entorno de la Function App (nunca del código).
 * Se evalúa al usarla, no al arrancar: así /api/salud responde aunque falte alguna.
 */
export interface Configuracion {
  tenantId: string;
  clientId: string;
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
    tenantId: variable('ENTRA_TENANT_ID'),
    clientId: variable('ENTRA_CLIENT_ID'),
    sqlServer: variable('SQL_SERVER'),
    sqlDatabase: variable('SQL_DATABASE'),
  };
}

/** Permiso (scope) delegado que expone la API en Entra y que deben llevar los tokens. */
export const SCOPE_API = 'acceso';

/** Cuenta de Storage (contenedor «capas», «fotos», «tracks»; tabla «posiciones»). Se lee al usarla. */
export function cuentaStorage(): string {
  return variable('STORAGE_ACCOUNT_NAME');
}
