import Dexie, { type Table } from 'dexie';
import type { FeatureCollection } from 'geojson';
import type { CapaProyecto } from '@/domain/capas/proyecto';
import type { ControlLocal } from '@/domain/controles/tipos';
import type { FormularioLocal, FotoLocal, RegistroLocal } from '@/domain/formularios/tipos';
import type { TrackRecord } from '@/domain/types';
import type { ZonaOffline } from '@/domain/mapaOffline/zonas';

export interface Preferencia {
  clave: string;
  valor: unknown;
}

/**
 * Base local (IndexedDB). Esquema versionado desde el día uno:
 * NUNCA edites una versión ya publicada; añade `this.version(N+1).stores({...}).upgrade(...)`.
 * Habrá móviles con datos sin subir, así que las migraciones deben conservar datos.
 *
 *  v1: tracks
 *  v2: preferencias (mapa base, capas activas…)
 *  v3: capasProyecto (fichas) y capasProyectoDatos (geometrías, aparte para no cargarlas todas al arrancar)
 *  v6: borrados (fichas ya enviadas que se borraron en el dispositivo y falta avisar a la nube)
 *  v5: fotos de las fichas (JPEG comprimidos, hasta enviarse)
 *  v7: controles (polígonos de control creados en el dispositivo, hasta que suben a la nube)
 *  v8: teselas (ortofoto guardada en el móvil para verla sin conexión) y zonasOffline (qué zonas se han descargado)
 *  v4: formularios (definiciones descargadas, una fila por versión) y registros (fichas de muestreo rellenadas en el dispositivo)
 */
class GeoCampoDB extends Dexie {
  tracks!: Table<TrackRecord, string>;
  preferencias!: Table<Preferencia, string>;
  capasProyecto!: Table<CapaProyecto, string>;
  capasProyectoDatos!: Table<{ id: string; datos: FeatureCollection }, string>;
  formularios!: Table<FormularioLocal, string>;
  registros!: Table<RegistroLocal, string>;
  fotos!: Table<FotoLocal, string>;
  borrados!: Table<{ id: string; en: number }, string>;
  controles!: Table<ControlLocal, string>;
  teselas!: Table<{ clave: string; datos: ArrayBuffer }, string>;
  zonasOffline!: Table<ZonaOffline, string>;

  constructor() {
    super('geocampo') // nombre interno histórico: NO cambiarlo (se perderían los datos de los móviles);
    this.version(1).stores({
      tracks: 'id, status, startedAt',
    });
    this.version(2).stores({
      tracks: 'id, status, startedAt',
      preferencias: 'clave',
    });
    this.version(3).stores({
      tracks: 'id, status, startedAt',
      preferencias: 'clave',
      capasProyecto: 'id, creada',
      capasProyectoDatos: 'id',
    });
    this.version(4).stores({
      tracks: 'id, status, startedAt',
      preferencias: 'clave',
      capasProyecto: 'id, creada',
      capasProyectoDatos: 'id',
      formularios: 'clave, id_formulario',
      registros: 'id, id_formulario, estado, modificado',
    });
    this.version(5).stores({
      tracks: 'id, status, startedAt',
      preferencias: 'clave',
      capasProyecto: 'id, creada',
      capasProyectoDatos: 'id',
      formularios: 'clave, id_formulario',
      registros: 'id, id_formulario, estado, modificado',
      fotos: 'id, registro',
    });
    this.version(6).stores({
      tracks: 'id, status, startedAt',
      preferencias: 'clave',
      capasProyecto: 'id, creada',
      capasProyectoDatos: 'id',
      formularios: 'clave, id_formulario',
      registros: 'id, id_formulario, estado, modificado',
      fotos: 'id, registro',
      borrados: 'id',
    });
    this.version(7).stores({
      tracks: 'id, status, startedAt',
      preferencias: 'clave',
      capasProyecto: 'id, creada',
      capasProyectoDatos: 'id',
      formularios: 'clave, id_formulario',
      registros: 'id, id_formulario, estado, modificado',
      fotos: 'id, registro',
      borrados: 'id',
      controles: 'id, creado',
    });
    this.version(8).stores({
      tracks: 'id, status, startedAt',
      preferencias: 'clave',
      capasProyecto: 'id, creada',
      capasProyectoDatos: 'id',
      formularios: 'clave, id_formulario',
      registros: 'id, id_formulario, estado, modificado',
      fotos: 'id, registro',
      borrados: 'id',
      controles: 'id, creado',
      teselas: 'clave',
      zonasOffline: 'id, creada',
    });
  }
}

export const db = new GeoCampoDB();

/** Pide al sistema que no borre los datos sin subir. Llamar al arrancar. */
export async function pedirPersistencia(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    /* sin soporte: seguimos */
  }
  return false;
}
