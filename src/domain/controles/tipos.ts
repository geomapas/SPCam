/**
 * Controles = polígonos de control (DATOS.md §6): un CONJUNTO DE PUNTOS UNIDOS, no un área que se mide.
 * Forma de lo que entrega la API (GET /api/controles) y de lo que guarda el móvil mientras no hay conexión.
 */

export interface EstadioControl {
  estadio: string;
  animales: number;
}

export interface EspecieControl {
  /** Código de la especie (p. ej. LOCUSTA_MIGRATORIA). */
  especie: string;
  /** En cuántos puntos del control aparece. */
  puntos: number;
  animales: number;
  /** Suma de la superficie de los transectos de los puntos donde aparece. */
  superficie_m2: number;
  /** animales / superficie_m2. La suma de las densidades por especie puede superar la total (es lo esperado). */
  densidad_ind_m2: number;
  estadios: EstadioControl[];
}

export interface ResumenControl {
  puntos: number;
  superficie_m2: number;
  animales_total: number;
  densidad_ind_m2: number;
  especies: EspecieControl[];
  otras_especies: Array<{ pregunta: string; codigo: string }>;
  otros_grupos: string[];
  /** Una fila por punto y especie, para la tabla detallada del área. */
  filas?: FilaPuntoEspecie[];
}

export interface FilaPuntoEspecie {
  punto: string;
  especie: string;
  estadio: string;
  ninfas: string[];
  animales: number;
  superficie_m2: number;
  densidad_ind_m2: number;
}

/** Un control tal como lo entrega la nube. */
export interface ControlNube {
  id: string;
  nombre: string | null;
  /** Texto libre del técnico que lo creó. */
  observaciones?: string | null;
  /** GeoJSON `Polygon` ([lon, lat], anillo cerrado). */
  geometria: unknown;
  creado_por: string;
  creado_por_nombre: string;
  creado_en: string;
  /** Puntos del control que el usuario puede ver. */
  registros: string[];
  /** Nombre de cada punto del control (vengan o no en la lista del mapa). */
  puntos?: Array<{ id: string; nombre: string }>;
  /** true = el control tiene más puntos que los que ve este usuario (el resumen es solo de los que ve). */
  parcial: boolean;
  resumen: ResumenControl;
}

/** Un control creado en el dispositivo (móvil), guardado hasta que sube a la nube. */
export interface ControlLocal {
  /** UUID creado en el dispositivo: es también el id en el servidor. */
  id: string;
  nombre: string | null;
  observaciones?: string | null;
  /** Texto GeoJSON `Polygon` (lo que genera `poligonoATexto`). */
  geometria: string;
  /** Ids de los registros (fichas) unidos. */
  registros: string[];
  creado: number;
  /** true = hay algo que comunicar a la nube (crear, o deshacer uno ya enviado). */
  pendienteNube: boolean;
  /** ms desde epoch del último envío correcto. */
  enviado_en?: number | null;
  /** true = el usuario lo deshizo; si ya estaba en la nube, falta avisar. Si nunca se envió, se borra sin más. */
  deshecho?: boolean;
  /** Texto genérico del último fallo que no merece reintento automático. Se borra al pulsar «Enviar ahora». */
  error_envio?: string | null;
}

/** Un punto (ficha) que se puede unir a un control. */
export interface PuntoUnible {
  id: string;
  lat: number;
  lon: number;
  /** Texto corto para listas («2026-302-2», «20261210-3F9A»…). */
  etiqueta: string;
  /** ms desde epoch, para la lista de la ventana de confirmación. */
  fecha: number;
  /**
   * LIBRE = se puede unir; EN_CONTROL = ya está en un control (un punto solo puede estar en uno);
   * NO_ENVIABLE = aún no está completa (un borrador no llega a la nube, así que no se puede unir);
   * SIN_ORTOPTEROS = la ficha no tiene ortópteros (o su densidad no llega al mínimo): no sirve para un área.
   */
  estado: 'LIBRE' | 'EN_CONTROL' | 'NO_ENVIABLE' | 'SIN_ORTOPTEROS';
}
