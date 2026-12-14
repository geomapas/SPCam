import type { AlmacenControles } from '@/domain/controles/gestor';
import { db } from './db';

/** Controles creados en el dispositivo (Dexie): funcionan sin conexión hasta que suben. */
export const almacenControles: AlmacenControles = {
  listar: () => db.controles.toArray(),
  async guardar(c) {
    await db.controles.put(c);
  },
  async borrar(id) {
    await db.controles.delete(id);
  },
};
