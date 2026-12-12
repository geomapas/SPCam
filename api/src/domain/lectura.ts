import { leerBlob } from '../data/blobs';
import { consultar } from '../data/sql';
import { esUuid } from './registros';
import type { UsuarioActual } from './usuarios';

/**
 * Lectura de registros para la web del gestor. El gestor (y el superusuario) ven todos; cualquier otro usuario solo los suyos.
 * Un registro que el usuario no puede ver responde igual que uno que no existe (404), para no revelar que existe.
 */
const esGestor = (u: UsuarioActual): boolean => u.esSuperusuario || u.rol === 'gestor';
const MAX_LISTA = 5000;
const iso = (d: Date | string | null): string | null => (d ? new Date(d).toISOString() : null);

export interface ResumenRegistro {
  id: string;
  id_formulario: string;
  version: number;
  nombre_punto: string | null;
  tecnico_email: string;
  fecha_hora: string;
  lat: number | null;
  lon: number | null;
  estado: string;
  enviado_en: string | null;
  fotos: number;
  animales_total: number | null;
  densidad_ind_m2: number | null;
  /** Grupos observados (códigos): SALTAMONTES si hay especies de saltamontes/langosta y los grupos marcados en «otras especies». */
  grupos: string[];
}

interface FilaResumen {
  id_registro: string;
  id_formulario: string;
  version: number;
  nombre_punto: string | null;
  tecnico_email: string;
  fecha_hora: Date;
  lat: number | null;
  lon: number | null;
  estado: string;
  enviado_en: Date | null;
  fotos: number;
  animales_total: number | null;
  densidad_ind_m2: number | null;
  hay_saltamontes: number | null;
  otros_grupos: string | null;
}

/** Registros visibles (sin los eliminados), los más recientes primero, hasta MAX_LISTA. */
export async function listarRegistros(u: UsuarioActual): Promise<{ registros: ResumenRegistro[]; truncado: boolean }> {
  const filas = await consultar<FilaResumen>(
    `SELECT TOP (${MAX_LISTA + 1}) r.id_registro, r.id_formulario, r.version, r.nombre_punto, r.tecnico_email, r.fecha_hora,
            r.lat, r.lon, r.estado, r.enviado_en,
            (SELECT COUNT(*) FROM dbo.SPCMTFOTOS f WHERE f.id_registro = r.id_registro AND f.eliminado_en IS NULL) AS fotos,
            (SELECT TOP 1 x.valor_numero FROM dbo.SPCMTRESPU x WHERE x.id_registro = r.id_registro AND x.pregunta = N'animales_total' AND x.eliminado_en IS NULL) AS animales_total,
            (SELECT TOP 1 x.valor_numero FROM dbo.SPCMTRESPU x WHERE x.id_registro = r.id_registro AND x.pregunta = N'densidad_ind_m2' AND x.eliminado_en IS NULL) AS densidad_ind_m2,
            (SELECT TOP 1 1 FROM dbo.SPCMTRESPU x WHERE x.id_registro = r.id_registro AND x.pregunta = N'especie' AND x.eliminado_en IS NULL) AS hay_saltamontes,
            (SELECT STRING_AGG(CAST(x.valor_opcion AS nvarchar(max)), N',') FROM dbo.SPCMTRESPU x WHERE x.id_registro = r.id_registro
                AND x.pregunta = N'grupos_otras_especies' AND x.eliminado_en IS NULL AND x.valor_opcion IS NOT NULL AND x.valor_opcion <> N'NINGUNA') AS otros_grupos
       FROM dbo.SPCMTREGIS r
      WHERE r.eliminado_en IS NULL AND (@todos = 1 OR r.tecnico_email = @email)
      ORDER BY r.fecha_hora DESC`,
    { todos: esGestor(u), email: u.email },
  );
  const truncado = filas.length > MAX_LISTA;
  return {
    truncado,
    registros: filas.slice(0, MAX_LISTA).map((f) => ({
      id: f.id_registro.toLowerCase(),
      id_formulario: f.id_formulario,
      version: f.version,
      nombre_punto: f.nombre_punto,
      tecnico_email: f.tecnico_email,
      fecha_hora: new Date(f.fecha_hora).toISOString(),
      lat: f.lat,
      lon: f.lon,
      estado: f.estado,
      enviado_en: iso(f.enviado_en),
      fotos: f.fotos,
      animales_total: f.animales_total,
      densidad_ind_m2: f.densidad_ind_m2,
      grupos: [...(f.hay_saltamontes ? ['SALTAMONTES'] : []), ...(f.otros_grupos ? f.otros_grupos.split(',') : [])],
    })),
  };
}

export interface RespuestaLeida {
  pregunta: string;
  fila: number | null;
  valor_opcion: string | null;
  valor_numero: number | null;
  valor_texto: string | null;
  valor_fecha: string | null;
}
export interface FotoLeida {
  id: string;
  pregunta: string | null;
  fila: number | null;
  fecha_hora: string | null;
  lat: number | null;
  lon: number | null;
  orientacion_grados: number | null;
}
export interface DetalleRegistro {
  registro: Omit<ResumenRegistro, 'fotos' | 'animales_total' | 'densidad_ind_m2' | 'grupos'> & { altitud_m: number | null; precision_m: number | null; modificado_en: string };
  respuestas: RespuestaLeida[];
  fotos: FotoLeida[];
  /** Definición congelada de la versión con la que se hizo el registro: etiquetas de preguntas y de opciones. */
  definicion: unknown;
}

interface FilaCabecera {
  id_registro: string;
  id_formulario: string;
  version: number;
  nombre_punto: string | null;
  tecnico_email: string;
  fecha_hora: Date;
  lat: number | null;
  lon: number | null;
  altitud_m: number | null;
  precision_m: number | null;
  estado: string;
  enviado_en: Date | null;
  modificado_en: Date;
  definicion_json: string | null;
}

async function cabecera(u: UsuarioActual, id: string): Promise<FilaCabecera | null> {
  if (!esUuid(id)) return null;
  const filas = await consultar<FilaCabecera>(
    `SELECT r.id_registro, r.id_formulario, r.version, r.nombre_punto, r.tecnico_email, r.fecha_hora, r.lat, r.lon,
            r.altitud_m, r.precision_m, r.estado, r.enviado_en, r.modificado_en, v.definicion_json
       FROM dbo.SPCMTREGIS r
       LEFT JOIN dbo.SPCMTVERSI v ON v.id_formulario = r.id_formulario AND v.version = r.version
      WHERE r.id_registro = @id AND r.eliminado_en IS NULL AND (@todos = 1 OR r.tecnico_email = @email)`,
    { id, todos: esGestor(u), email: u.email },
  );
  return filas[0] ?? null;
}

export async function detalleRegistro(u: UsuarioActual, id: string): Promise<DetalleRegistro | null> {
  const c = await cabecera(u, id);
  if (!c) return null;
  const [respuestas, fotos] = await Promise.all([
    consultar<{ pregunta: string; fila: number | null; valor_opcion: string | null; valor_numero: number | null; valor_texto: string | null; valor_fecha: Date | null }>(
      `SELECT pregunta, fila, valor_opcion, valor_numero, valor_texto, valor_fecha
         FROM dbo.SPCMTRESPU WHERE id_registro = @id AND eliminado_en IS NULL ORDER BY fila, pregunta`,
      { id },
    ),
    consultar<{ id_foto: string; pregunta: string | null; fila: number | null; fecha_hora: Date | null; lat: number | null; lon: number | null; orientacion_grados: number | null }>(
      `SELECT id_foto, pregunta, fila, fecha_hora, lat, lon, orientacion_grados
         FROM dbo.SPCMTFOTOS WHERE id_registro = @id AND eliminado_en IS NULL ORDER BY fecha_hora, id_foto`,
      { id },
    ),
  ]);
  return {
    registro: {
      id: c.id_registro.toLowerCase(),
      id_formulario: c.id_formulario,
      version: c.version,
      nombre_punto: c.nombre_punto,
      tecnico_email: c.tecnico_email,
      fecha_hora: new Date(c.fecha_hora).toISOString(),
      lat: c.lat,
      lon: c.lon,
      altitud_m: c.altitud_m,
      precision_m: c.precision_m,
      estado: c.estado,
      enviado_en: iso(c.enviado_en),
      modificado_en: new Date(c.modificado_en).toISOString(),
    },
    respuestas: respuestas.map((r) => ({ ...r, valor_fecha: iso(r.valor_fecha) })),
    fotos: fotos.map((f) => ({
      id: f.id_foto.toLowerCase(),
      pregunta: f.pregunta,
      fila: f.fila,
      fecha_hora: iso(f.fecha_hora),
      lat: f.lat,
      lon: f.lon,
      orientacion_grados: f.orientacion_grados,
    })),
    definicion: c.definicion_json ? (JSON.parse(c.definicion_json) as unknown) : null,
  };
}

/** Los bytes (JPEG) de una foto del registro, o null si no existe o el usuario no puede ver el registro. */
export async function archivoDeFoto(u: UsuarioActual, idRegistro: string, idFoto: string): Promise<Buffer | null> {
  if (!esUuid(idFoto) || !(await cabecera(u, idRegistro))) return null;
  const filas = await consultar<{ ruta_almacenamiento: string }>(
    // la ruta sale siempre de la base de datos (nunca del cliente) y la foto debe ser de ese registro
    `SELECT ruta_almacenamiento FROM dbo.SPCMTFOTOS WHERE id_foto = @foto AND id_registro = @id AND eliminado_en IS NULL`,
    { foto: idFoto, id: idRegistro },
  );
  const ruta = filas[0]?.ruta_almacenamiento;
  if (!ruta) return null;
  try {
    return await leerBlob('fotos', ruta.replace(/^fotos\//, ''));
  } catch {
    return null;
  }
}
