import type { FeatureCollection } from 'geojson';
import type { CapaProyecto } from './proyecto';

/** Ficha de una capa guardada en la nube (sin sus geometrías). */
export interface FichaNube {
  id: string;
  nombre: string;
  nElementos: number;
  color: string;
  opacidad?: number;
  /** Hora del servidor de la última subida (ms). */
  actualizada: number;
  /** false = me la han compartido (solo lectura). */
  propia: boolean;
}

/**
 * Copia de las capas en la nube (Azure: ficha en SQL, geometrías en Blob Storage, a través de la API).
 * La interfaz ya está lista; la implementación real llega con los endpoints de capas (paso 5 del plan).
 */
export interface Nube {
  readonly disponible: boolean;
  /** Sube la capa y devuelve la hora del servidor (ms) de esa versión. */
  subir(capa: CapaProyecto, datos: FeatureCollection): Promise<number>;
  listar(): Promise<FichaNube[]>;
  descargar(id: string): Promise<{ capa: CapaProyecto; datos: FeatureCollection }>;
  compartirCon(correos: string[], capa: CapaProyecto): Promise<void>;
}

export class NubeNoDisponible extends Error {
  constructor() {
    super('La nube todavía no está conectada: se activará cuando la API de capas esté lista.');
    this.name = 'NubeNoDisponible';
  }
}

/** Mientras no exista la conexión con la API de capas. */
export const nubeNoConectada: Nube = {
  disponible: false,
  subir: () => Promise.reject(new NubeNoDisponible()),
  listar: async () => [],
  descargar: () => Promise.reject(new NubeNoDisponible()),
  compartirCon: () => Promise.reject(new NubeNoDisponible()),
};
