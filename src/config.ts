/** Para poder completar una ficha, la ubicación debe tener como mucho esta imprecisión (metros). Cámbiala solo aquí. */
export const FICHA_PRECISION_MAXIMA_M = 20;

/** Ajustes del seguimiento GPS. Cámbialos aquí, no repartidos por el código. */
export const GPS = {
  /** Metros mínimos entre puntos (el plugin no emite si te mueves menos). */
  distanciaMinimaM: 5,
  /** Se descartan fixes con peor precisión que esto (metros). */
  precisionMaximaM: 50,
  /** Cada cuántos puntos se actualiza el contador en la base local. */
  guardarMetadatosCadaN: 10,
  tituloNotificacion: 'SPCam: grabando recorrido',
  textoNotificacion: 'Toca para volver a la app. Se guarda cada punto.',
} as const;

export const CARPETA_TRACKS = 'tracks';

/** Capas del proyecto: por debajo de este zoom se ven como pinpoints; a partir de él, como geometrías (igual que GEOmapas). */
export const UMBRAL_PINS_ZOOM = 14;
/** Hasta este número de elementos los pinpoints llevan el icono de chincheta; por encima se dibujan como puntos (más ligeros). */
export const LIMITE_PINES_ICONO = 3000;

/** Transparencia del relleno de las geometrías de las capas del proyecto (igual que GEOmapas). */
export const OPACIDAD_RELLENO = 0.25;

/** Fichas de muestreo (formularios). */
export const FORMULARIOS = {
  /** Superficie del transecto en m². La fija el código de la app (no el técnico) y se guarda en cada muestreo. */
  superficieTransectoM2: 20,
  /** Retraso del guardado automático del borrador tras la última edición (ms). */
  autoguardadoMs: 400,
  /** Zoom mínimo al ir al punto de una ficha. */
  zoomAlAbrir: 17,
  /** Mínimo entre envíos automáticos de fichas (al volver la red o la app). Tras completar una ficha se envía enseguida. */
  envioMinEntreVueltasMs: 30_000,
  /** Mínimo entre descargas automáticas de formularios (ms). */
  descargaMinEntreVueltasMs: 60_000,
} as const;

/** Fotos de las fichas. La API admite JPEG de hasta 6 MB y 30 por registro, y un cuerpo de hasta 40 MB (las fotos viajan en base64, +33 %). */
export const FOTOS = {
  /** Lado mayor máximo, en píxeles (una cámara de 12 MP, 4000×3000, queda en 2560×1920). */
  maxLado: 2560,
  /** Calidad JPEG de partida. */
  calidad: 0.85,
  /** Se recomprime (menos calidad y, si hace falta, menos píxeles) hasta quedar por debajo de este tamaño, en bytes. */
  maxBytes: 1_500_000,
  maxPorRegistro: 30,
  /** Suma máxima de las fotos de una ficha, en bytes (para que el envío, con base64, quepa en los 40 MB de la API). */
  maxBytesFicha: 28_000_000,
  /** Sello impreso en las fotos hechas con la cámara de la app (más adelante, configurable por el usuario). */
  sello: {
    activo: true,
    /** Líneas de texto, de arriba abajo: id (del control), cuadricula, fechaHora, coordenadas. */
    campos: ['id', 'cuadricula', 'fechaHora', 'coordenadas'] as readonly string[],
    /** Minimapa a la izquierda con el punto y la flecha del rumbo. */
    minimapa: true,
    /** Lado del minimapa sobre el terreno, en metros. */
    minimapaMetros: 250,
    /** Milisegundos máximos para bajar el fondo del minimapa (sin conexión se dibuja sin fondo). */
    minimapaEsperaMs: 2000,
  },
} as const;

/** Ortofoto sin conexión (solo en el APK): zonas que el técnico descarga al móvil. */
export const OFFLINE = {
  /** Con «incluir vistas más alejadas»: se guardan también los niveles desde este hasta el máximo-1 (suma ~1/3 más). El máximo es `zoomMaxDescarga`. */
  zoomMinAlejado: 14,
  /** Zoom máximo que se descarga (~46 cm/píxel). Es solo el respaldo: con cobertura se ve el PNOA online a más detalle. */
  zoomMaxDescarga: 18,
  /** Teselas que se piden a la vez a un servicio que las calcula al vuelo (WMS de la Junta): sin pasarse, es un servicio público. */
  concurrencia: 8,
  /** Ídem a un servicio de teselas pregeneradas (PNOA del IGN): aguantan más peticiones a la vez. */
  concurrenciaTeselas: 16,
  reintentos: 3,
  /** Fallos seguidos (ya reintentados) tras los cuales se para la descarga por falta de conexión. */
  fallosSeguidosMax: 15,
  /** Tope de teselas por zona (~2 GB a calidad alta): por encima hay que dibujar un recuadro menor. */
  maxTeselasZona: 150_000,
  /** Teselas que se miden de verdad (descargadas y recomprimidas) para estimar el peso antes de bajar la zona. */
  muestra: 8,
  /** Teselas por lote: se comprueba qué falta y se escribe en la base de una vez. */
  lote: 400,
  /** Calidad JPEG de la recompresión según lo elegido. «Alta» casi no se nota; «baja» es la más ligera. */
  calidades: { alta: 0.8, media: 0.6, baja: 0.45 },
  calidadPorDefecto: 'media',
  /** Peso medio por tesela (bytes) si no se puede medir la muestra. */
  bytesPorTeselaDefecto: { alta: 22_000, media: 15_000, baja: 10_000 },
} as const;
