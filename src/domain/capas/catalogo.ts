/**
 * Catálogo de cartografía: mapas base y capas temáticas, definidos como DATOS.
 * Añadir o quitar una capa = tocar solo este archivo (y su permiso, si procede).
 *
 * OJO con el uso offline: antes de guardar teselas de cualquier fuente en el móvil hay que
 * comprobar sus condiciones de uso (las teselas de Google NO se pueden guardar).
 */
export interface FuenteWms {
  tipo: 'wms';
  url: string;
  capas: string;
  formato: 'image/png' | 'image/jpeg';
  transparente: boolean;
  version: '1.1.1' | '1.3.0';
  mayusculas: boolean;
  minZoom?: number;
  maxZoom: number;
  maxNativeZoom: number;
  /** clase CSS con el filtro de color (ver estilos.css) */
  claseCss?: string;
  atribucion: string;
}

export interface FuenteXyz {
  tipo: 'xyz';
  url: string;
  maxZoom: number;
  maxNativeZoom: number;
  atribucion: string;
}

export type Fuente = FuenteWms | FuenteXyz;

export type IconoBase = 'satelite' | 'mapa';

export interface MapaBase {
  id: string;
  nombre: string;
  /** Texto corto del selector */
  etiqueta: string;
  icono: IconoBase;
  fuente: Fuente;
  /** Se puede guardar en el móvil para verlo sin conexión (solo APK). Solo para fuentes con licencia que lo permita (WMS o teselas XYZ). */
  sinConexion?: boolean;
  /** WMS equivalente, para el minimapa del sello de las fotos. */
  minimapa?: FuenteWms;
}

export interface CapaTematica {
  id: string;
  nombre: string;
  /** color de la muestra junto al nombre */
  color: string;
  visiblePorDefecto: boolean;
  fuente: FuenteWms;
}

export const MAPAS_BASE: readonly MapaBase[] = [
  {
    id: 'pnoa',
    nombre: 'Ortofoto',
    etiqueta: 'Ortofoto',
    icono: 'satelite',
    sinConexion: true,
    // El sello de las fotos pide una sola imagen de un recuadro: eso lo da el WMS del mismo PNOA.
    minimapa: {
      tipo: 'wms',
      url: 'https://www.ign.es/wms-inspire/pnoa-ma',
      capas: 'OI.OrthoimageCoverage',
      formato: 'image/jpeg',
      transparente: false,
      version: '1.3.0',
      mayusculas: true,
      maxZoom: 21,
      maxNativeZoom: 19,
      atribucion: 'PNOA cedido por © Instituto Geográfico Nacional (CC BY 4.0)',
    },
    // PNOA Máxima Actualidad del IGN/CNIG, servicio de teselas (WMTS). Licencia CC BY 4.0, sin limitaciones de acceso declaradas.
    // Niveles 0–19 pregenerados (25 cm nativos en la mayor parte); el 20 lo calcula el servidor al vuelo por interpolación,
    // por eso la fuente nativa llega a 19 y el resto es ampliación (y no se descarga).
    fuente: {
      tipo: 'xyz',
      url: 'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}',
      maxZoom: 21,
      maxNativeZoom: 19,
      atribucion: 'PNOA cedido por © Instituto Geográfico Nacional (CC BY 4.0)',
    },
  },
  {
    id: 'topografico',
    nombre: 'Mapa',
    etiqueta: 'Mapa',
    icono: 'mapa',
    // PROVISIONAL: OpenStreetMap estándar. Sustituible por una fuente topográfica oficial.
    fuente: {
      tipo: 'xyz',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      maxZoom: 21,
      maxNativeZoom: 19,
      atribucion: '© OpenStreetMap',
    },
  },
];

export const BASE_POR_DEFECTO = 'pnoa';

/** Capas precargadas. Por ahora solo los recintos SIGPAC; para añadir otra, basta una entrada más aquí. */
export const CAPAS_TEMATICAS: readonly CapaTematica[] = [
  {
    id: 'recintos',
    nombre: 'Recintos SIGPAC',
    color: '#ff00ff',
    visiblePorDefecto: true,
    fuente: {
      tipo: 'wms',
      url: 'https://geoservicios.castillalamancha.es/arcgis/services/Vector/Recintos_sigpac/MapServer/WMSServer',
      capas: '0',
      formato: 'image/png',
      transparente: true,
      version: '1.1.1',
      mayusculas: true,
      minZoom: 14,
      maxZoom: 21,
      maxNativeZoom: 20,
      claseCss: 'capa-recintos',
      atribucion: 'SIGPAC · Junta de Comunidades de Castilla-La Mancha',
    },
  },
];
