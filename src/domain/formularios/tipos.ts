/** Definición de un formulario (la «definicion_json» congelada que entrega la API) y registro local. */
export type TipoRespuesta =
  | 'OPCION'
  | 'OPCION_MULTIPLE'
  | 'NUMERO_ENTERO'
  | 'NUMERO_DECIMAL'
  | 'TEXTO'
  | 'FECHA_HORA'
  | 'SI_NO'
  | 'FOTO'
  | 'CALCULADO'
  | 'GEOMETRIA';

/** Condición simple de igualdad: se muestra si la pregunta vale alguno de los valores (o, si es múltiple, «contiene»). */
export interface CondicionDef {
  pregunta: string;
  valores: string[];
}

export interface PreguntaDef {
  codigo: string;
  texto: string;
  ayuda: string | null;
  tipo_respuesta: TipoRespuesta;
  catalogo: string | null;
  obligatoria: boolean;
  orden: number;
  unidad: string | null;
  valor_min: number | null;
  valor_max: number | null;
  condicion: CondicionDef | null;
  /** Nombre del cálculo predefinido en el código de la app (calculos.ts). */
  calculo: string | null;
  /** Cómo se pinta una pregunta de opciones: lista desplegable o cápsulas (por defecto, cápsulas si son pocas). */
  presentacion?: 'DESPLEGABLE' | 'CAPSULAS' | null;
}

export interface BloqueDef {
  codigo: string;
  titulo: string;
  orden: number;
  repetible: boolean;
  min_filas: number | null;
  max_filas: number | null;
  condicion: CondicionDef | null;
  preguntas: PreguntaDef[];
}

export interface OpcionDef {
  codigo: string;
  etiqueta: string;
  orden: number;
  /** p. ej. «Ninguna»: al marcarla se desmarcan las demás. */
  excluyente?: boolean;
}

export interface DefinicionFormulario {
  id_formulario: string;
  /** Código de 3 caracteres para los nombres de punto y de recorrido (si falta, las 3 primeras letras del id). */
  codigo_corto?: string | null;
  version: number;
  nombre: string;
  bloques: BloqueDef[];
  catalogos: Record<string, { nombre: string; opciones: OpcionDef[] }>;
}

/** Valor de una respuesta: código de opción, número, texto, lista de códigos (selección múltiple) o vacío. */
export type Valor = string | number | string[] | null;

export interface FilaLocal {
  /** Identificador interno de la fila (no viaja al servidor: allí la fila es su posición, 1, 2, 3…). */
  uid: string;
  valores: Record<string, Valor>;
}

export type EstadoRegistro = 'BORRADOR' | 'COMPLETO' | 'VALIDADO';

/** Ficha rellenada (o en curso) guardada en el dispositivo. */
export interface RegistroLocal {
  /** UUID creado en el dispositivo: es también el id en el servidor. */
  id: string;
  id_formulario: string;
  version: number;
  nombre_punto: string | null;
  /** ms desde epoch */
  fecha_hora: number;
  lat: number | null;
  lon: number | null;
  altitud_m: number | null;
  precision_m: number | null;
  estado: EstadoRegistro;
  /** Respuestas de las preguntas de bloques NO repetibles, por código de pregunta. */
  valores: Record<string, Valor>;
  /** Filas de cada bloque repetible, por código de bloque. */
  filas: Record<string, FilaLocal[]>;
  creado: number;
  modificado: number;
  /** true = tiene cambios que aún no están en la nube. */
  pendienteNube: boolean;
  /** ms desde epoch del último envío correcto (la ficha ya estaba en la nube con esos datos). */
  enviado_en?: number | null;
  /** Texto genérico del último fallo que no merece reintento automático (el servidor la rechazó). Se borra al editar la ficha. */
  error_envio?: string | null;
}

/** Foto de una ficha, guardada en el dispositivo hasta que se envía (JPEG ya comprimido). */
export interface FotoLocal {
  /** UUID creado en el dispositivo: es también el id de la foto en el servidor. */
  id: string;
  registro: string;
  pregunta: string;
  /** Fila del bloque repetible a la que pertenece (uid de `FilaLocal`); null si la pregunta no es de un bloque repetible. */
  filaUid: string | null;
  fecha_hora: number;
  lat: number | null;
  lon: number | null;
  /** Rumbo (0–360°, 0 = norte) hacia el que apuntaba la cámara; null si no se pudo medir. */
  azimut?: number | null;
  /** Nº de foto dentro de la ficha (1, 2, 3…): forma parte de su nombre. Las fotos antiguas no lo tienen. */
  numero?: number | null;
  blob: Blob;
  /** true = la foto ya está en la nube (la ficha se abrió desde allí): al reenviar viaja sin el archivo. */
  en_nube?: boolean;
}

/** Formulario descargado de la nube y guardado en el dispositivo (una versión). */
export interface FormularioLocal {
  /** «id_formulario@version» */
  clave: string;
  id_formulario: string;
  version: number;
  nombre: string;
  descripcion: string | null;
  publicada_en: string | null;
  definicion: DefinicionFormulario;
  descargado_en: number;
  /** false = en la última descarga ya no estaba asignado: no se pueden crear fichas nuevas (las que existen se conservan). */
  asignado: boolean;
}

/** Lo que entrega GET /api/formularios por cada formulario. */
export interface FormularioNube {
  id_formulario: string;
  nombre: string;
  descripcion: string | null;
  version: number;
  publicada_en: string | null;
  definicion: DefinicionFormulario;
}

/** Algo que impide pasar la ficha a «completa». */
export interface Problema {
  bloque: string;
  /** Posición (0, 1, 2…) de la fila dentro de un bloque repetible. */
  fila?: number;
  filaUid?: string;
  pregunta: string;
  mensaje: string;
}
