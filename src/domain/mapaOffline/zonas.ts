import { OFFLINE } from '@/config';
import { contarTeselas, rangosDe, type Limites } from './teselas';

export type Calidad = 'alta' | 'media' | 'baja';
export const CALIDADES: readonly { id: Calidad; texto: string }[] = [
  { id: 'alta', texto: 'Alta' },
  { id: 'media', texto: 'Media' },
  { id: 'baja', texto: 'Baja' },
];

/** Una zona de ortofoto guardada (o a medias) en el móvil. */
export interface ZonaOffline {
  id: string;
  nombre: string;
  creada: number;
  /** id del mapa base (catálogo) */
  fuente: string;
  limites: Limites;
  niveles: number[];
  calidad: Calidad;
  /** teselas que cubre la zona */
  total: number;
  /** teselas ya guardadas */
  hechas: number;
  /** peso de lo descargado, en bytes */
  bytes: number;
  estado: 'completa' | 'incompleta';
}

/** Pesos medios por tesela medidos con la muestra (o los de por defecto). */
export type PesosTesela = Record<Calidad, number>;

export interface Estimacion {
  teselas: number;
  bytes: number;
}

export function estimar(limites: Limites, niveles: readonly number[], calidad: Calidad, pesos: PesosTesela): Estimacion {
  const teselas = contarTeselas(rangosDe(limites, niveles));
  return { teselas, bytes: teselas * pesos[calidad] };
}

export function formatoBytes(b: number): string {
  if (b >= 1e9) return `${(b / 1e9).toFixed(b >= 1e10 ? 0 : 1).replace('.', ',')} GB`;
  if (b >= 1e6) return `${Math.round(b / 1e6)} MB`;
  return `${Math.max(1, Math.round(b / 1e3))} KB`;
}

export const formatoNumero = (n: number): string => n.toLocaleString('es-ES');

export const PESOS_POR_DEFECTO: PesosTesela = { ...OFFLINE.bytesPorTeselaDefecto };
