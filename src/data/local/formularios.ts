import { esMio } from '@/data/local/propietario';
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

  listarRegistros: async () => (await db.registros.orderBy('modificado').reverse().toArray()).filter(esMio),
  leerRegistro: (id) => db.registros.get(id),
  async guardarRegistro(r) {
    await db.registros.put(r);
  },
  async borrarRegistro(id, avisarANube) {
    await db.transaction('rw', db.registros, db.fotos, db.borrados, async () => {
      await db.fotos.where('registro').equals(id).delete();
      await db.registros.delete(id);
      if (avisarANube) await db.borrados.put({ id, en: Date.now() });
    });
  },
  async listarBorrados() {
    // «en» no es un índice de la tabla: se ordena aquí
    return (await db.borrados.toArray()).filter(esMio).sort((a, b) => a.en - b.en).map((b) => b.id);
  },
  async quitarBorrado(id) {
    await db.borrados.delete(id);
  },

  listarFotos: (registro) => db.fotos.where('registro').equals(registro).toArray(),
  async guardarFoto(f) {
    await db.fotos.put(f);
  },
  async borrarFotos(ids) {
    await db.fotos.bulkDelete(ids);
  },
  base64DeFoto: (f) =>
    new Promise((ok, mal) => {
      const lector = new FileReader();
      lector.onload = () => ok(String(lector.result).replace(/^data:[^,]*,/, ''));
      lector.onerror = () => mal(new Error('No se pudo leer la foto.'));
      lector.readAsDataURL(f.blob);
    }),
};
