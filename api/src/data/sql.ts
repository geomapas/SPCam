import { DefaultAzureCredential } from '@azure/identity';
import { ConnectionPool, MAX, NVarChar, type config as ConfigMssql } from 'mssql';
import { config } from '../config';

// En Azure usa la identidad administrada de la Function (sin contraseñas); en local, la sesión de «az login».
const credencial = new DefaultAzureCredential();
const VIDA_POOL_MS = 50 * 60 * 1000; // se recrea antes de que caduque el token (≥ 60 min)
const ESPERA_REINTENTO_MS = 8000;

let actual: { pool: Promise<ConnectionPool>; caduca: number } | null = null;

async function crearPool(): Promise<ConnectionPool> {
  const c = config();
  const token = await credencial.getToken('https://database.windows.net/.default');
  const opciones: ConfigMssql = {
    server: c.sqlServer,
    database: c.sqlDatabase,
    authentication: { type: 'azure-active-directory-access-token', options: { token: token.token } },
    options: { encrypt: true },
    pool: { max: 4, idleTimeoutMillis: 30000 },
    connectionTimeout: 30000,
    requestTimeout: 30000,
  };
  const pool = new ConnectionPool(opciones);
  await pool.connect();
  return pool;
}

/** La base gratuita se pausa sola: el primer acceso tras una pausa puede fallar mientras se reanuda. */
async function conReintentos(): Promise<ConnectionPool> {
  let ultimo: unknown;
  for (let intento = 0; intento < 4; intento++) {
    try {
      return await crearPool();
    } catch (e) {
      ultimo = e;
      await new Promise((r) => setTimeout(r, ESPERA_REINTENTO_MS));
    }
  }
  throw ultimo;
}

async function obtenerPool(): Promise<ConnectionPool> {
  if (actual && Date.now() < actual.caduca) {
    try {
      return await actual.pool;
    } catch {
      actual = null;
    }
  }
  const anterior = actual;
  actual = { pool: conReintentos(), caduca: Date.now() + VIDA_POOL_MS };
  if (anterior) {
    setTimeout(() => void anterior.pool.then((p) => p.close()).catch(() => undefined), 60000).unref();
  }
  return actual.pool;
}

/** Texto largo (p. ej. un JSON de decenas de KB): se envía como NVARCHAR(MAX) para que SQL no lo recorte. */
export class TextoLargo {
  constructor(readonly valor: string) {}
}

export type ParametroSql = string | number | boolean | null | TextoLargo;

/** Consulta parametrizada (nunca se concatenan valores en el texto SQL). */
export async function consultar<T>(texto: string, parametros: Record<string, ParametroSql> = {}): Promise<T[]> {
  const pool = await obtenerPool();
  const peticion = pool.request();
  for (const [nombre, valor] of Object.entries(parametros)) {
    if (valor instanceof TextoLargo) peticion.input(nombre, NVarChar(MAX), valor.valor);
    else peticion.input(nombre, valor);
  }
  const resultado = await peticion.query<T>(texto);
  return resultado.recordset ?? [];
}
