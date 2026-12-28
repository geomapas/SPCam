import { leerBlob } from '../data/blobs';
import { consultar } from '../data/sql';
import { esUuid } from './registros';
import { tiene, type UsuarioActual } from './usuarios';

/**
 * Lectura de registros para la web del gestor. El gestor (y el superusuario) ven todos; cualquier otro usuario solo los suyos.
 * Un registro que el usuario no puede ver responde igual que uno que no existe (404), para no revelar que existe.
 */
/** Qué registros ve: los de todos, o solo los suyos (si no tiene ninguno de los dos permisos, no ve ninguno). */
const alcance = (u: UsuarioActual): { todos: boolean; email: string } => ({
  todos: tiene(u, 'ver_fichas_de_todos'),
  email: tiene(u, 'ver_fichas_propias') ? u.email : '\u0000',
});

/** Sin el permiso de ventana completa, nunca se devuelve nada anterior a los últimos 7 días. */
export function limitarDesde(u: UsuarioActual, desde: string | null): string | null {
  if (tiene(u, 'ver_ventana_completa_fechas')) return desde;
  const limite = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, -1);
  return desde && desde > limite ? desde : limite;
}
const MAX_LISTA = 5000;
const iso = (d: Date | string | null): string | null => (d ? new Date(d).toISOString() : null);

export interface ResumenRegistro {
  id: string;
  id_formulario: string;
  version: number;
  nombre_punto: string | null;
  tecnico_email: string;
  tecnico_nombre: string;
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
  /** Especies detectadas (para filtrar): `clave` = «pregunta:código»; estadio y densidad solo en saltamontes. */
  filas: FilaEspecie[];
}

export interface FilaEspecie {
  clave: string;
  estadio: string | null;
  densidad: number | null;
}

/** Etiquetas de las opciones de filtro (sacadas de las definiciones de formulario). */
export interface OpcionesFiltro {
  especies: Array<{ clave: string; etiqueta: string; grupo: string }>;
  estadios: Array<{ codigo: string; etiqueta: string }>;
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
  tecnico_nombre: string | null;
  fotos: number;
  animales_total: number | null;
  densidad_ind_m2: number | null;
  hay_saltamontes: number | null;
  otros_grupos: string | null;
}

interface FilaRespuestaEspecie {
  id_registro: string;
  pregunta: string;
  fila: number | null;
  valor_opcion: string | null;
  valor_numero: number | null;
}

/** Especies, estadios y densidades de cada registro visible (una consulta para todos; se juntan por fila en memoria). */
async function filasPorRegistro(u: UsuarioActual, desde: string | null): Promise<Map<string, FilaEspecie[]>> {
  const rs = await consultar<FilaRespuestaEspecie>(
    `SELECT x.id_registro, x.pregunta, x.fila, x.valor_opcion, x.valor_numero
       FROM dbo.SPCMTRESPU x JOIN dbo.SPCMTREGIS r ON r.id_registro = x.id_registro
      WHERE x.eliminado_en IS NULL AND r.eliminado_en IS NULL AND (@todos = 1 OR r.tecnico_email = @email)
        AND (@desde IS NULL OR r.fecha_hora >= CAST(@desde AS datetime2(3)))
        AND (x.pregunta IN (N'especie', N'estadio', N'densidad_fila_ind_m2') OR x.pregunta LIKE N'especies[_]%')`,
    { ...alcance(u), desde },
  );
  interface Parcial {
    clave?: string;
    estadio: string | null;
    densidad: number | null;
  }
  const salto = new Map<string, Map<number, Parcial>>();
  const otras = new Map<string, FilaEspecie[]>();
  for (const r of rs) {
    const id = r.id_registro.toLowerCase();
    if (r.pregunta === 'especie' || r.pregunta === 'estadio' || r.pregunta === 'densidad_fila_ind_m2') {
      const filas = salto.get(id) ?? new Map<number, Parcial>();
      const f = filas.get(r.fila ?? 0) ?? { estadio: null, densidad: null };
      if (r.pregunta === 'especie' && r.valor_opcion) f.clave = `especie:${r.valor_opcion}`;
      else if (r.pregunta === 'estadio') f.estadio = r.valor_opcion;
      else if (r.pregunta === 'densidad_fila_ind_m2') f.densidad = r.valor_numero;
      filas.set(r.fila ?? 0, f);
      salto.set(id, filas);
    } else if (r.valor_opcion) {
      const l = otras.get(id) ?? [];
      l.push({ clave: `${r.pregunta}:${r.valor_opcion}`, estadio: null, densidad: null });
      otras.set(id, l);
    }
  }
  const salida = new Map<string, FilaEspecie[]>();
  for (const id of new Set([...salto.keys(), ...otras.keys()])) {
    const a = [...(salto.get(id)?.values() ?? [])].filter((f): f is Parcial & { clave: string } => Boolean(f.clave));
    salida.set(id, [...a.map((f) => ({ clave: f.clave, estadio: f.estadio, densidad: f.densidad })), ...(otras.get(id) ?? [])]);
  }
  return salida;
}

interface DefinicionFiltro {
  bloques?: Array<{ orden?: number; preguntas?: Array<{ codigo: string; texto?: string; catalogo?: string }> }>;
  catalogos?: Record<string, { opciones?: Array<{ codigo: string; etiqueta?: string }> }>;
}

/** Etiquetas de las especies y estadios, leídas de las definiciones de formulario (las de versiones nuevas mandan). */
export async function opcionesDeFiltro(): Promise<OpcionesFiltro> {
  const versiones = await consultar<{ definicion_json: string | null }>(
    `SELECT definicion_json FROM dbo.SPCMTVERSI WHERE definicion_json IS NOT NULL AND estado IN (N'PUBLICADA', N'RETIRADA') ORDER BY version`,
  );
  const especies = new Map<string, { clave: string; etiqueta: string; grupo: string }>();
  const estadios = new Map<string, string>();
  for (const v of versiones) {
    let d: DefinicionFiltro;
    try {
      d = JSON.parse(v.definicion_json ?? '') as DefinicionFiltro;
    } catch {
      continue;
    }
    // en el orden del formulario: bloques por `orden`, y dentro de cada uno preguntas y opciones tal como están definidas
    for (const b of [...(d.bloques ?? [])].sort((x, y) => (x.orden ?? 0) - (y.orden ?? 0))) {
      for (const p of b.preguntas ?? []) {
        const opciones = p.catalogo ? d.catalogos?.[p.catalogo]?.opciones : undefined;
        if (!opciones) continue;
        if (p.codigo === 'estadio') for (const o of opciones) estadios.set(o.codigo, o.etiqueta ?? o.codigo);
        else if (p.codigo === 'especie' || p.codigo.startsWith('especies_')) {
          const t = (p.texto ?? '').replace(/^Especies de /i, '');
          const grupo = p.codigo === 'especie' ? 'Saltamontes' : t ? t.charAt(0).toUpperCase() + t.slice(1) : p.codigo;
          for (const o of opciones) especies.set(`${p.codigo}:${o.codigo}`, { clave: `${p.codigo}:${o.codigo}`, etiqueta: o.etiqueta ?? o.codigo, grupo });
        }
      }
    }
  }
  return { especies: [...especies.values()], estadios: [...estadios].map(([codigo, etiqueta]) => ({ codigo, etiqueta })) };
}

/**
 * `desde` (ISO 8601 o null): solo registros con fecha_hora igual o posterior. La web lo manda al abrir (por defecto, la última semana) para no
 * descargar ni pintar toda la campaña. Devuelve null si el texto no es una fecha válida.
 */
export function desdeComoFechaSql(v: string | null | undefined): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return undefined;
  const d = new Date(t);
  if (d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100) return undefined;
  return d.toISOString().slice(0, -1); // datetime2 en UTC, sin «Z»
}

/** Registros visibles (sin los eliminados), los más recientes primero, hasta MAX_LISTA (y, si se indica, desde esa fecha). */
export async function listarRegistros(u: UsuarioActual, desdePedido: string | null = null): Promise<{ registros: ResumenRegistro[]; truncado: boolean; opciones: OpcionesFiltro }> {
  const desde = limitarDesde(u, desdePedido);
  const [filasEspecies, opciones] = await Promise.all([filasPorRegistro(u, desde), opcionesDeFiltro()]);
  const filas = await consultar<FilaResumen>(
    `SELECT TOP (${MAX_LISTA + 1}) r.id_registro, r.id_formulario, r.version, r.nombre_punto, r.tecnico_email, r.fecha_hora,
            r.lat, r.lon, r.estado, r.enviado_en, un.nombre AS tecnico_nombre,
            (SELECT COUNT(*) FROM dbo.SPCMTFOTOS f WHERE f.id_registro = r.id_registro AND f.eliminado_en IS NULL) AS fotos,
            (SELECT TOP 1 x.valor_numero FROM dbo.SPCMTRESPU x WHERE x.id_registro = r.id_registro AND x.pregunta = N'animales_total' AND x.eliminado_en IS NULL) AS animales_total,
            (SELECT TOP 1 x.valor_numero FROM dbo.SPCMTRESPU x WHERE x.id_registro = r.id_registro AND x.pregunta = N'densidad_ind_m2' AND x.eliminado_en IS NULL) AS densidad_ind_m2,
            (SELECT TOP 1 1 FROM dbo.SPCMTRESPU x WHERE x.id_registro = r.id_registro AND x.pregunta = N'especie' AND x.eliminado_en IS NULL) AS hay_saltamontes,
            (SELECT STRING_AGG(CAST(x.valor_opcion AS nvarchar(max)), N',') FROM dbo.SPCMTRESPU x WHERE x.id_registro = r.id_registro
                AND x.pregunta = N'grupos_otras_especies' AND x.eliminado_en IS NULL AND x.valor_opcion IS NOT NULL AND x.valor_opcion <> N'NINGUNA') AS otros_grupos
       FROM dbo.SPCMTREGIS r
       LEFT JOIN dbo.usuarios un ON un.email = r.tecnico_email
      WHERE r.eliminado_en IS NULL AND (@todos = 1 OR r.tecnico_email = @email)
        AND (@desde IS NULL OR r.fecha_hora >= CAST(@desde AS datetime2(3)))
      ORDER BY r.fecha_hora DESC`,
    { ...alcance(u), desde },
  );
  const truncado = filas.length > MAX_LISTA;
  return {
    truncado,
    opciones,
    registros: filas.slice(0, MAX_LISTA).map((f) => ({
      id: f.id_registro.toLowerCase(),
      id_formulario: f.id_formulario,
      version: f.version,
      nombre_punto: f.nombre_punto,
      tecnico_email: f.tecnico_email,
      tecnico_nombre: f.tecnico_nombre ?? f.tecnico_email,
      fecha_hora: new Date(f.fecha_hora).toISOString(),
      lat: f.lat,
      lon: f.lon,
      estado: f.estado,
      enviado_en: iso(f.enviado_en),
      fotos: f.fotos,
      animales_total: f.animales_total,
      densidad_ind_m2: f.densidad_ind_m2,
      filas: filasEspecies.get(f.id_registro.toLowerCase()) ?? [],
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
  numero: number | null;
}
export interface DetalleRegistro {
  registro: Omit<ResumenRegistro, 'fotos' | 'animales_total' | 'densidad_ind_m2' | 'grupos' | 'filas'> & { altitud_m: number | null; precision_m: number | null; modificado_en: string };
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
  tecnico_nombre: string | null;
}

async function cabecera(u: UsuarioActual, id: string): Promise<FilaCabecera | null> {
  if (!esUuid(id)) return null;
  const filas = await consultar<FilaCabecera>(
    `SELECT r.id_registro, r.id_formulario, r.version, r.nombre_punto, r.tecnico_email, r.fecha_hora, r.lat, r.lon,
            r.altitud_m, r.precision_m, r.estado, r.enviado_en, r.modificado_en, v.definicion_json, un.nombre AS tecnico_nombre
       FROM dbo.SPCMTREGIS r
       LEFT JOIN dbo.usuarios un ON un.email = r.tecnico_email
       LEFT JOIN dbo.SPCMTVERSI v ON v.id_formulario = r.id_formulario AND v.version = r.version
      WHERE r.id_registro = @id AND r.eliminado_en IS NULL AND (@todos = 1 OR r.tecnico_email = @email)`,
    { id, ...alcance(u) },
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
    consultar<{ id_foto: string; pregunta: string | null; fila: number | null; fecha_hora: Date | null; lat: number | null; lon: number | null; orientacion_grados: number | null; numero: number | null }>(
      `SELECT id_foto, pregunta, fila, fecha_hora, lat, lon, orientacion_grados, numero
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
      tecnico_nombre: c.tecnico_nombre ?? c.tecnico_email,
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
      numero: f.numero,
    })),
    definicion: c.definicion_json ? (JSON.parse(c.definicion_json) as unknown) : null,
  };
}

/** Los bytes (JPEG) de una foto del registro, o null si no existe o el usuario no puede ver el registro. */
export async function archivoDeFoto(u: UsuarioActual, idRegistro: string, idFoto: string): Promise<Buffer | null> {
  if (!esUuid(idFoto) || !(await cabecera(u, idRegistro))) return null;
  const filas = await consultar<{ ruta_almacenamiento: string }>(
    // la ruta sale siempre de la base de datos (nunca del cliente) y la foto debe ser de ese registro
    // el gestor también ve las fotos quitadas después (las necesita el histórico)
    `SELECT ruta_almacenamiento FROM dbo.SPCMTFOTOS WHERE id_foto = @foto AND id_registro = @id AND (eliminado_en IS NULL OR @gestor = 1)`,
    { foto: idFoto, id: idRegistro, gestor: tiene(u, 'ver_historial_ficha') },
  );
  const ruta = filas[0]?.ruta_almacenamiento;
  if (!ruta) return null;
  try {
    return await leerBlob('fotos', ruta.replace(/^fotos\//, ''));
  } catch {
    return null;
  }
}
