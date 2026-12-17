import { db } from './db';
import type { Table } from 'dexie';

/** Cada dato de trabajo lleva el correo de quien lo creó: cada usuario solo ve y envía lo suyo. */
let actual = '';
const TABLAS = () => [db.tracks, db.registros, db.borrados, db.controles] as unknown as Table<Fila, string>[];
type Fila = { propietario?: string };

for (const t of TABLAS()) {
  t.hook('creating', (_pk, obj) => {
    obj.propietario ??= actual;
  });
  // Al reescribir una fila se conserva su autor aunque el objeto nuevo no lo traiga.
  t.hook('updating', (_cambios, _pk, obj) => {
    const p = (obj as Fila).propietario;
    return p ? { propietario: p } : undefined;
  });
}

export const esMio = (fila: unknown): boolean => ((fila as Fila).propietario ?? actual) === actual;

export async function fijarPropietario(email: string): Promise<void> {
  actual = email.toLowerCase();
  // Datos anteriores a este cambio (sin autor): se asignan al primero que entra.
  for (const t of TABLAS()) await t.toCollection().modify((f) => void (f.propietario ||= actual));
}
