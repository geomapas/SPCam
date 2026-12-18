import type { FeatureCollection } from 'geojson';
import type { CapaProyecto } from './proyecto';

/** Ficha de una capa guardada en la nube (sin sus geometrías). */
export interface FichaNube {
  id: string;
  nombre: string;
  nElementos: number;
  color: string;
  opacidad?: number;
  /** Hora del servidor de la última subida o cambio (ms). */
  actualizada: number;
  /** false = (obsoleto) antes las compartidas eran de solo lectura; ahora siempre true. */
  propia: boolean;
  /** true = cargada en el panel de capas del usuario; false = quitada (sigue en la nube y se recupera con «Añadir capa»). */
  enPanel: boolean;
  /** Encendida en el mapa. */
  visible: boolean;
  /** Posición en el panel (menor = más arriba); null = sin ordenar. */
  orden: number | null;
  /** Sube cada vez que se suben las geometrías: si es mayor que la del dispositivo, hay que volver a bajarlas. */
  versionDatos: number;
}

/** Hora del servidor (ms) y versión de las geometrías tras subir o cambiar una capa. */
export interface ResultadoSubida {
  hora: number;
  versionDatos: number;
}

/** Cambios de ficha o de estado que se envían a la nube sin geometrías. */
export interface CambiosFichaNube {
  nombre?: string;
  color?: string;
  opacidad?: number | null;
  visible?: boolean;
  enPanel?: boolean;
  orden?: number | null;
}

/**
 * Copia de las capas en la nube (Azure: ficha en SQL, geometrías en Blob Storage, a través de la API).
 * Es la fuente de verdad: web y móvil ven las mismas capas, con el mismo estado (cargada, visible, orden).
 */
export interface Nube {
  readonly disponible: boolean;
  /** Sube la capa con sus geometrías y su estado. Lanza CapaEliminadaEnNube si se eliminó definitivamente. */
  subir(capa: CapaProyecto, datos: FeatureCollection): Promise<ResultadoSubida>;
  /** Cambia solo la ficha o el estado (ligero, sin geometrías). */
  cambiarFicha(id: string, cambios: CambiosFichaNube): Promise<ResultadoSubida>;
  listar(): Promise<FichaNube[]>;
  descargar(id: string): Promise<{ capa: CapaProyecto; datos: FeatureCollection }>;
  /** Elimina DEFINITIVAMENTE la capa de la nube. */
  eliminar(id: string): Promise<void>;
  /** Da una COPIA de la capa a cada destinatario: pasa a ser suya y no depende de la tuya. */
  compartirCon(correos: string[], capa: CapaProyecto): Promise<ResultadoCompartir>;
}

export interface ResultadoCompartir {
  compartidas: string[];
  yaCompartidas: string[];
  noEncontrados: string[];
}

export class NubeNoDisponible extends Error {
  constructor() {
    super('La nube todavía no está conectada: se activará cuando la API de capas esté lista.');
    this.name = 'NubeNoDisponible';
  }
}

/** La capa se eliminó definitivamente de la nube (desde otro dispositivo): el dispositivo debe soltarla. */
export class CapaEliminadaEnNube extends Error {
  constructor() {
    super('La capa se eliminó de la nube.');
    this.name = 'CapaEliminadaEnNube';
  }
}

/** Mientras no exista la conexión con la API de capas. */
export const nubeNoConectada: Nube = {
  disponible: false,
  subir: () => Promise.reject(new NubeNoDisponible()),
  cambiarFicha: () => Promise.reject(new NubeNoDisponible()),
  listar: async () => [],
  descargar: () => Promise.reject(new NubeNoDisponible()),
  eliminar: () => Promise.reject(new NubeNoDisponible()),
  compartirCon: () => Promise.reject(new NubeNoDisponible()),
};
