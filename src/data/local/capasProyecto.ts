import type { AlmacenProyecto } from '@/domain/capas/proyecto';
import { db } from './db';

/** Capas del proyecto guardadas en la base local (Dexie): funcionan sin conexión. */
export const almacenProyecto: AlmacenProyecto = {
  listar: () => db.capasProyecto.toArray(),
  async leerDatos(id) {
    return (await db.capasProyectoDatos.get(id))?.datos;
  },
  async guardarNueva(capa, datos) {
    await db.transaction('rw', db.capasProyecto, db.capasProyectoDatos, async () => {
      await db.capasProyectoDatos.put({ id: capa.id, datos });
      await db.capasProyecto.put(capa);
    });
  },
  async reemplazarDatos(id, datos, ficha) {
    await db.transaction('rw', db.capasProyecto, db.capasProyectoDatos, async () => {
      await db.capasProyectoDatos.put({ id, datos });
      await db.capasProyecto.update(id, ficha);
    });
  },
  async actualizar(id, cambios) {
    await db.capasProyecto.update(id, cambios);
  },
  async leerDescartadas() {
    return ((await db.preferencias.get('capas.descartadas'))?.valor as string[] | undefined) ?? [];
  },
  async guardarDescartadas(ids) {
    await db.preferencias.put({ clave: 'capas.descartadas', valor: ids });
  },
  async borrar(id) {
    await db.transaction('rw', db.capasProyecto, db.capasProyectoDatos, async () => {
      await db.capasProyecto.delete(id);
      await db.capasProyectoDatos.delete(id);
    });
  },
};
