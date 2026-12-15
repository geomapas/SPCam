import { DefaultAzureCredential } from '@azure/identity';
import { TableClient } from '@azure/data-tables';
import { cuentaStorage } from '../config';

// Identidad administrada de la Function (rol «Storage Table Data Contributor»); en local, «az login».
const credencial = new DefaultAzureCredential();
const clientes = new Map<string, Promise<TableClient>>();

/** Cliente de una tabla de la cuenta de Storage (p. ej. «posiciones»). La primera vez crea la tabla si no existe. */
export function tabla(nombre: string): Promise<TableClient> {
  let c = clientes.get(nombre);
  if (!c) {
    const cliente = new TableClient(`https://${cuentaStorage()}.table.core.windows.net`, nombre, credencial);
    c = cliente
      .createTable()
      .catch((e: { statusCode?: number }) => {
        if (e?.statusCode !== 409) throw e; // 409 = ya existe
      })
      .then(() => cliente);
    clientes.set(nombre, c);
    c.catch(() => clientes.delete(nombre)); // si falla, se vuelve a intentar en la siguiente petición
  }
  return c;
}
