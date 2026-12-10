import type { AlmacenFormularios } from '@/domain/formularios/gestor';
import { db } from './db';

/** Formularios descargados y fichas rellenadas, guardados en la base local (Dexie): funcionan sin conexión. */
export const almacenFormularios: AlmacenFormularios = {
  listarFormularios: () => db.formularios.toArray(),

  async guardarDescarga(formularios, idsAsignados) {
    await db.transaction('rw', db.formularios, async () => {
      // Se conservan todas las versiones descargadas (una ficha empezada con la v1 sigue necesitando su definición).
      await db.formularios.bulkPut(formularios);
      // Lo que ya no está asignado deja de ofrecerse para fichas nuevas, pero no se borra.
      await db.formularios.toCollection().modify((f) => {
        f.asignado = idsAsignados.includes(f.id_formulario);
      });
    });
  },

  listarRegistros: () => db.registros.orderBy('modificado').reverse().toArray(),
  leerRegistro: (id) => db.registros.get(id),
  async guardarRegistro(r) {
    await db.registros.put(r);
  },
  async borrarRegistro(id) {
    await db.registros.delete(id);
  },
};
