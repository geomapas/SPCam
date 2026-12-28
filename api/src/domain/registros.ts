import { consultar, TextoLargo } from '../data/sql';
import { subirBlob } from '../data/blobs';
import { tiene, type UsuarioActual } from './usuarios';

/** Tope del cuerpo de una petición (JSON con las fotos en base64). */
export const MAX_BYTES_REGISTRO = 40 * 1024 * 1024;
const MAX_BYTES_FOTO = 6 * 1024 * 1024;
const MAX_FOTOS = 30;
const MAX_RESPUESTAS = 1000;
const MAX_FILAS = 200;
const MAX_TEXTO = 10_000;
const MAX_VERTICES = 20_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODIGO = /^[A-Za-z0-9_]{1,50}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export const esUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

// ───────────────────────── Definición del formulario (definicion_json) ─────────────────────────
interface PreguntaDef {
  codigo: string;
  tipo_respuesta: string;
  catalogo: string | null;
  valor_min: number | null;
  valor_max: number | null;
}
interface BloqueDef {
  codigo: string;
  repetible: boolean;
  max_filas: number | null;
  preguntas: PreguntaDef[];
}
interface OpcionDef {
  codigo: string;
  excluyente?: boolean;
}
interface Definicion {
  bloques: BloqueDef[];
  catalogos: Record<string, { opciones: OpcionDef[] }>;
}
interface InfoPregunta {
  def: PreguntaDef;
  repetible: boolean;
  maxFilas: number;
  opciones: Map<string, boolean> | null; // código → excluyente
}

function indexar(d: Definicion): Map<string, InfoPregunta> {
  const mapa = new Map<string, InfoPregunta>();
  for (const b of d.bloques ?? []) {
    for (const p of b.preguntas ?? []) {
      const cat = p.catalogo ? d.catalogos?.[p.catalogo] : undefined;
      mapa.set(p.codigo, {
        def: p,
        repetible: Boolean(b.repetible),
        maxFilas: Math.min(b.max_filas ?? MAX_FILAS, MAX_FILAS),
        opciones: cat ? new Map(cat.opciones.map((o) => [o.codigo, Boolean(o.excluyente)])) : null,
      });
    }
  }
  return mapa;
}

// ───────────────────────── Entrada validada ─────────────────────────
interface RespuestaSql {
  id: string;
  pregunta: string;
  fila: number | null;
  valor_opcion: string | null;
  valor_numero: number | null;
  valor_texto: string | null;
  valor_fecha: string | null;
}
interface FotoSql {
  id: string;
  pregunta: string | null;
  fila: number | null;
  ruta: string;
  fecha_hora: string | null;
  lat: number | null;
  lon: number | null;
  orientacion_grados: number | null;
  numero: number | null;
}
interface FotoEntrada {
  fila: FotoSql;
  datos: Buffer | null; // null = la foto ya está en la nube (solo se actualizan sus datos)
}
interface RegistroEntrada {
  id_formulario: string;
  version: number;
  reg: Record<string, unknown>;
  estado: string;
  respuestas: RespuestaSql[];
  fotos: FotoEntrada[];
}

type Validacion = { ok: true; valor: RegistroEntrada } | { ok: false; motivo: string };
const no = (motivo: string): { ok: false; motivo: string } => ({ ok: false, motivo });

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const numeroOpc = (v: unknown, min: number, max: number): number | null | undefined =>
  v === undefined || v === null ? null : typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;

/** Fecha ISO → texto para datetime2 en UTC (sin «Z», que SQL no admite en datetime2 con seguridad). */
function aFechaSql(v: unknown, minAnio = 2020): string | null {
  if (typeof v !== 'string') return null;
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  if (d.getUTCFullYear() < minAnio || t > Date.now() + 2 * 86_400_000) return null;
  return d.toISOString().slice(0, -1);
}

/** Cabecera mínima para localizar la versión del formulario antes de validar el resto. */
export function leerCabecera(cuerpo: unknown): { id_formulario: string; version: number } | null {
  if (!esObjeto(cuerpo)) return null;
  const { id_formulario: f, version: v } = cuerpo;
  if (typeof f !== 'string' || !CODIGO.test(f) || typeof v !== 'number' || !Number.isInteger(v) || v < 1) return null;
  return { id_formulario: f, version: v };
}

function posicionValida(p: unknown): boolean {
  return (
    Array.isArray(p) &&
    p.length >= 2 &&
    p.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    (p[0] as number) >= -180 && (p[0] as number) <= 180 &&
    (p[1] as number) >= -90 && (p[1] as number) <= 90
  );
}
function anilloValido(a: unknown): number {
  if (!Array.isArray(a) || a.length < 4 || !a.every(posicionValida)) return -1;
  const ini = a[0] as number[];
  const fin = a[a.length - 1] as number[];
  return ini[0] === fin[0] && ini[1] === fin[1] ? a.length : -1;
}
function poligonoOk(c: unknown): number {
  if (!Array.isArray(c) || c.length === 0) return -1;
  let total = 0;
  for (const anillo of c) {
    const n = anilloValido(anillo);
    if (n < 0) return -1;
    total += n;
  }
  return total;
}

/** Acepta una geometría (o un Feature con ella) Polygon / MultiPolygon y devuelve la geometría como texto. */
function geometriaComoTexto(v: unknown): string | null {
  let g: unknown = v;
  if (typeof g === 'string') {
    if (g.length > 2_000_000) return null;
    try {
      g = JSON.parse(g);
    } catch {
      return null;
    }
  }
  if (esObjeto(g) && g['type'] === 'Feature') g = g['geometry'];
  if (!esObjeto(g)) return null;
  let vertices = -1;
  if (g['type'] === 'Polygon') vertices = poligonoOk(g['coordinates']);
  else if (g['type'] === 'MultiPolygon' && Array.isArray(g['coordinates']) && g['coordinates'].length > 0) {
    vertices = 0;
    for (const p of g['coordinates'] as unknown[]) {
      const n = poligonoOk(p);
      if (n < 0) {
        vertices = -1;
        break;
      }
      vertices += n;
    }
  }
  if (vertices < 0 || vertices > MAX_VERTICES) return null;
  return JSON.stringify({ type: g['type'], coordinates: g['coordinates'] });
}

/** Comprueba `fila` según el bloque de la pregunta: obligatoria y ≥ 1 si es repetible; ausente si no lo es. */
function filaValida(fila: unknown, info: InfoPregunta): number | null | undefined {
  if (!info.repetible) return fila === undefined || fila === null ? null : undefined;
  return typeof fila === 'number' && Number.isInteger(fila) && fila >= 1 && fila <= info.maxFilas ? fila : undefined;
}

function validarRespuestas(lista: unknown, indice: Map<string, InfoPregunta>): { ok: true; valor: RespuestaSql[] } | { ok: false; motivo: string } {
  if (!Array.isArray(lista) || lista.length > MAX_RESPUESTAS) return no('respuestas: formato o cantidad');
  const salida: RespuestaSql[] = [];
  const ids = new Set<string>();
  const unicas = new Set<string>(); // pregunta|fila|opción
  const multiples = new Map<string, string[]>(); // pregunta|fila → opciones
  for (const r of lista) {
    if (!esObjeto(r) || !esUuid(r['id'])) return no('respuesta: id');
    const id = r['id'].toLowerCase();
    if (ids.has(id)) return no('respuesta: id repetido');
    ids.add(id);
    const pregunta = r['pregunta'];
    const info = typeof pregunta === 'string' ? indice.get(pregunta) : undefined;
    if (!info || typeof pregunta !== 'string') return no(`respuesta: pregunta desconocida (${String(pregunta)})`);
    const tipo = info.def.tipo_respuesta;
    if (tipo === 'FOTO') return no(`respuesta: ${pregunta} es FOTO (va en «fotos»)`);
    const fila = filaValida(r['fila'], info);
    if (fila === undefined) return no(`respuesta: fila no válida (${pregunta})`);
    const v = r['valor'];
    if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) continue; // vacío = no aplica
    const out: RespuestaSql = { id, pregunta, fila, valor_opcion: null, valor_numero: null, valor_texto: null, valor_fecha: null };
    const clave = `${pregunta}|${fila ?? ''}`;
    switch (tipo) {
      case 'OPCION':
      case 'OPCION_MULTIPLE': {
        if (typeof v !== 'string' || !info.opciones?.has(v)) return no(`respuesta: opción no válida (${pregunta})`);
        out.valor_opcion = v;
        break;
      }
      case 'SI_NO': {
        const s = v === true ? 'SI' : v === false ? 'NO' : v;
        if (s !== 'SI' && s !== 'NO') return no(`respuesta: SI_NO (${pregunta})`);
        out.valor_opcion = s;
        break;
      }
      case 'NUMERO_ENTERO':
      case 'NUMERO_DECIMAL':
      case 'CALCULADO': {
        if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) >= 1e13) return no(`respuesta: número (${pregunta})`);
        if (tipo === 'NUMERO_ENTERO' && !Number.isInteger(v)) return no(`respuesta: entero (${pregunta})`);
        if (tipo !== 'CALCULADO') {
          if (info.def.valor_min !== null && v < info.def.valor_min) return no(`respuesta: por debajo del mínimo (${pregunta})`);
          if (info.def.valor_max !== null && v > info.def.valor_max) return no(`respuesta: por encima del máximo (${pregunta})`);
        }
        out.valor_numero = v;
        break;
      }
      case 'TEXTO': {
        if (typeof v !== 'string' || v.length > MAX_TEXTO) return no(`respuesta: texto (${pregunta})`);
        out.valor_texto = v;
        break;
      }
      case 'FECHA_HORA': {
        const f = aFechaSql(v);
        if (!f) return no(`respuesta: fecha (${pregunta})`);
        out.valor_fecha = f;
        break;
      }
      case 'GEOMETRIA': {
        const g = geometriaComoTexto(v);
        if (!g) return no(`respuesta: geometría no válida (${pregunta})`);
        out.valor_texto = g;
        break;
      }
      default:
        return no(`respuesta: tipo no soportado (${tipo})`);
    }
    if (tipo === 'OPCION_MULTIPLE') {
      const k = `${clave}|${out.valor_opcion ?? ''}`;
      if (unicas.has(k)) return no(`respuesta: opción repetida (${pregunta})`);
      unicas.add(k);
      multiples.set(clave, [...(multiples.get(clave) ?? []), out.valor_opcion as string]);
    } else {
      if (unicas.has(clave)) return no(`respuesta: pregunta repetida (${pregunta})`);
      unicas.add(clave);
    }
    salida.push(out);
  }
  for (const [clave, opciones] of multiples) {
    const info = indice.get(clave.split('|')[0] as string);
    if (opciones.length > 1 && opciones.some((o) => info?.opciones?.get(o))) return no(`respuesta: opción excluyente junto a otras (${clave})`);
  }
  return { ok: true, valor: salida };
}

function validarFotos(
  lista: unknown,
  id_registro: string,
  indice: Map<string, InfoPregunta>,
  idsEnNube: Set<string>,
): { ok: true; valor: FotoEntrada[] } | { ok: false; motivo: string } {
  if (lista === undefined || lista === null) return { ok: true, valor: [] };
  if (!Array.isArray(lista) || lista.length > MAX_FOTOS) return no('fotos: formato o cantidad');
  const salida: FotoEntrada[] = [];
  const ids = new Set<string>();
  for (const f of lista) {
    if (!esObjeto(f) || !esUuid(f['id'])) return no('foto: id');
    const id = f['id'].toLowerCase();
    if (ids.has(id)) return no('foto: id repetido');
    ids.add(id);
    let pregunta: string | null = null;
    let fila: number | null = null;
    if (f['pregunta'] !== undefined && f['pregunta'] !== null) {
      const info = typeof f['pregunta'] === 'string' ? indice.get(f['pregunta']) : undefined;
      if (!info || info.def.tipo_respuesta !== 'FOTO') return no('foto: la pregunta no es de tipo FOTO');
      const fv = filaValida(f['fila'], info);
      if (fv === undefined) return no('foto: fila no válida');
      pregunta = info.def.codigo;
      fila = fv;
    } else if (f['fila'] !== undefined && f['fila'] !== null) return no('foto: fila sin pregunta');
    const lat = numeroOpc(f['lat'], -90, 90);
    const lon = numeroOpc(f['lon'], -180, 180);
    const rumbo = numeroOpc(f['orientacion_grados'], 0, 360);
    if (lat === undefined || lon === undefined || rumbo === undefined) return no('foto: coordenadas u orientación');
    const numeroFoto = numeroOpc(f['numero'], 1, 999);
    if (numeroFoto === undefined) return no('foto: número');
    const fecha = f['fecha_hora'] === undefined || f['fecha_hora'] === null ? null : aFechaSql(f['fecha_hora']);
    if (f['fecha_hora'] !== undefined && f['fecha_hora'] !== null && !fecha) return no('foto: fecha');

    let datos: Buffer | null = null;
    const b64 = f['datos_base64'];
    if (b64 === undefined || b64 === null) {
      if (!idsEnNube.has(id)) return no('foto: sin datos y no existe en la nube');
    } else {
      if (typeof b64 !== 'string' || b64.length % 4 !== 0 || b64.length > Math.ceil((MAX_BYTES_FOTO * 4) / 3) + 8 || !BASE64.test(b64)) {
        return no('foto: base64');
      }
      datos = Buffer.from(b64, 'base64');
      if (datos.length < 4 || datos.length > MAX_BYTES_FOTO || datos[0] !== 0xff || datos[1] !== 0xd8 || datos[2] !== 0xff) {
        return no('foto: no es un JPEG o es demasiado grande');
      }
    }
    salida.push({
      fila: { id, pregunta, fila, ruta: `fotos/${id_registro}/${id}.jpg`, fecha_hora: fecha, lat, lon, orientacion_grados: rumbo, numero: numeroFoto === null ? null : Math.round(numeroFoto) },
      datos,
    });
  }
  return { ok: true, valor: salida };
}

/** Valida el cuerpo completo contra la definición congelada de la versión. Nada de lo que falle llega al cliente (solo al registro). */
export function validarRegistro(
  cuerpo: unknown,
  id_registro: string,
  definicion: Definicion,
  esGestor: boolean,
  idsFotosEnNube: Set<string>,
): Validacion {
  const cab = leerCabecera(cuerpo);
  if (!cab || !esObjeto(cuerpo)) return no('cabecera');
  const indice = indexar(definicion);

  const punto = cuerpo['nombre_punto'];
  if (punto !== undefined && punto !== null && (typeof punto !== 'string' || punto.length > 100)) return no('nombre_punto');
  const fecha = aFechaSql(cuerpo['fecha_hora']);
  if (!fecha) return no('fecha_hora');
  const lat = numeroOpc(cuerpo['lat'], -90, 90);
  const lon = numeroOpc(cuerpo['lon'], -180, 180);
  const alt = numeroOpc(cuerpo['altitud_m'], -1000, 10000);
  const prec = numeroOpc(cuerpo['precision_m'], 0, 1_000_000);
  if (lat === undefined || lon === undefined || alt === undefined || prec === undefined) return no('coordenadas');
  const estado = cuerpo['estado'];
  if (estado !== 'BORRADOR' && estado !== 'COMPLETO' && estado !== 'VALIDADO') return no('estado');
  if (estado === 'VALIDADO' && !esGestor) return no('estado VALIDADO sin permiso de validar');

  const r = validarRespuestas(cuerpo['respuestas'], indice);
  if (!r.ok) return r;
  const f = validarFotos(cuerpo['fotos'], id_registro, indice, idsFotosEnNube);
  if (!f.ok) return f;

  return {
    ok: true,
    valor: {
      id_formulario: cab.id_formulario,
      version: cab.version,
      estado,
      reg: {
        id_formulario: cab.id_formulario,
        version: cab.version,
        nombre_punto: typeof punto === 'string' ? punto.trim() || null : null,
        fecha_hora: fecha,
        lat,
        lon,
        altitud_m: alt,
        precision_m: prec,
        estado,
      },
      respuestas: r.valor,
      fotos: f.valor,
    },
  };
}

// ───────────────────────── Guardado (todo o nada) ─────────────────────────
/**
 * Fragmento SQL: guarda en la variable `v` (nvarchar(max)) cómo está AHORA el registro @idr (cabecera, respuestas y fotos vivas)
 * en JSON, con un orden fijo para poder comparar dos instantáneas. Sirve para el histórico (tabla SPCMTHISTO, db/016).
 */
export const sqlInstantanea = (v: string): string => `
SET ${v} = (SELECT r.id_formulario, r.version, r.nombre_punto, r.tecnico_email, r.fecha_hora, r.lat, r.lon, r.altitud_m, r.precision_m, r.estado,
    JSON_QUERY((SELECT id_respuesta AS id, pregunta, fila, valor_opcion, valor_numero, valor_texto, valor_fecha
                  FROM dbo.SPCMTRESPU WHERE id_registro = r.id_registro AND eliminado_en IS NULL
                 ORDER BY pregunta, fila, valor_opcion, id_respuesta FOR JSON PATH)) AS respuestas,
    JSON_QUERY((SELECT id_foto AS id, pregunta, fila, fecha_hora, lat, lon, orientacion_grados, numero
                  FROM dbo.SPCMTFOTOS WHERE id_registro = r.id_registro AND eliminado_en IS NULL
                 ORDER BY id_foto FOR JSON PATH)) AS fotos
  FROM dbo.SPCMTREGIS r WHERE r.id_registro = @idr FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);`;

/**
 * Un solo lote SQL en una transacción: registro + respuestas + fotos, o nada. Es idempotente por UUID:
 * reenviar el mismo registro actualiza en vez de duplicar. Lo que ya no viene en el envío se marca con
 * `eliminado_en` (no se borra). Errores de negocio con THROW: 50403 prohibido, 50404 no existe, 50400/50409 conflicto.
 * Parámetros: @id, @email, @gestor (bit), @accion (EDITADO | RESTAURADO), @detalle, @registrar (bit: solo las ediciones desde la web dejan histórico), @reg, @resp, @fotos (JSON).
 * Si el registro ya existía y el envío cambia algo, deja una fila en el histórico (SPCMTHISTO) con cómo estaba antes. Si cambia este texto, regenerar db/pruebas/.
 */
export const LOTE_GUARDAR_REGISTRO = `
SET XACT_ABORT ON;
DECLARE @idr uniqueidentifier = CAST(@id AS uniqueidentifier);
DECLARE @idf nvarchar(50), @ver int, @punto nvarchar(100), @fecha datetime2(3), @lat float, @lon float, @alt float, @prec float, @est nvarchar(10);
SELECT @idf = idf, @ver = ver, @punto = punto, @fecha = fecha, @lat = lat, @lon = lon, @alt = alt, @prec = prec, @est = est
  FROM OPENJSON(@reg) WITH (idf nvarchar(50) '$.id_formulario', ver int '$.version', punto nvarchar(100) '$.nombre_punto',
       fecha datetime2(3) '$.fecha_hora', lat float '$.lat', lon float '$.lon', alt float '$.altitud_m', prec float '$.precision_m', est nvarchar(10) '$.estado');

BEGIN TRANSACTION;

DECLARE @tecnico nvarchar(320), @estadoPrevio nvarchar(10), @idfPrevio nvarchar(50), @verPrevia int, @borrado datetime2(3);
DECLARE @antes nvarchar(max) = NULL, @despues nvarchar(max) = NULL;
SELECT @tecnico = tecnico_email, @estadoPrevio = estado, @idfPrevio = id_formulario, @verPrevia = version, @borrado = eliminado_en
  FROM dbo.SPCMTREGIS WITH (UPDLOCK, HOLDLOCK) WHERE id_registro = @idr;

IF @tecnico IS NOT NULL
BEGIN
  IF @borrado IS NOT NULL THROW 50404, N'no_encontrada', 1;
  IF @gestor = 0 AND (@tecnico <> @email OR @estadoPrevio = N'VALIDADO') THROW 50403, N'prohibido', 1;
  IF @idfPrevio <> @idf OR @verPrevia <> @ver THROW 50400, N'formulario_distinto', 1;
  IF @registrar = 1
  BEGIN
${sqlInstantanea('@antes')}
  END;
  UPDATE dbo.SPCMTREGIS
     SET nombre_punto = @punto, fecha_hora = @fecha, lat = @lat, lon = @lon, altitud_m = @alt, precision_m = @prec,
         estado = @est, modificado_en = SYSUTCDATETIME(), enviado_en = SYSUTCDATETIME()
   WHERE id_registro = @idr;
END
ELSE
BEGIN
  INSERT INTO dbo.SPCMTREGIS (id_registro, id_formulario, version, nombre_punto, tecnico_email, fecha_hora, lat, lon, altitud_m, precision_m, estado, enviado_en)
  VALUES (@idr, @idf, @ver, @punto, @email, @fecha, @lat, @lon, @alt, @prec, @est, SYSUTCDATETIME());
END;

-- Respuestas
IF EXISTS (SELECT 1 FROM dbo.SPCMTRESPU r JOIN OPENJSON(@resp) WITH (id uniqueidentifier '$.id') j ON r.id_respuesta = j.id WHERE r.id_registro <> @idr)
  THROW 50409, N'respuesta_de_otro_registro', 1;
UPDATE dbo.SPCMTRESPU SET eliminado_en = SYSUTCDATETIME()
 WHERE id_registro = @idr AND eliminado_en IS NULL
   AND id_respuesta NOT IN (SELECT id FROM OPENJSON(@resp) WITH (id uniqueidentifier '$.id'));
MERGE dbo.SPCMTRESPU AS t
USING (SELECT id, pregunta, fila, vopcion, vnumero, vtexto, vfecha
         FROM OPENJSON(@resp) WITH (id uniqueidentifier '$.id', pregunta nvarchar(50) '$.pregunta', fila int '$.fila',
              vopcion nvarchar(50) '$.valor_opcion', vnumero decimal(18,4) '$.valor_numero',
              vtexto nvarchar(max) '$.valor_texto', vfecha datetime2(3) '$.valor_fecha')) AS s
   ON t.id_respuesta = s.id
WHEN MATCHED THEN UPDATE SET pregunta = s.pregunta, fila = s.fila, valor_opcion = s.vopcion, valor_numero = s.vnumero,
                             valor_texto = s.vtexto, valor_fecha = s.vfecha, eliminado_en = NULL
WHEN NOT MATCHED THEN INSERT (id_respuesta, id_registro, pregunta, fila, valor_opcion, valor_numero, valor_texto, valor_fecha)
     VALUES (s.id, @idr, s.pregunta, s.fila, s.vopcion, s.vnumero, s.vtexto, s.vfecha);

-- Fotos (el archivo ya está en Storage)
IF EXISTS (SELECT 1 FROM dbo.SPCMTFOTOS r JOIN OPENJSON(@fotos) WITH (id uniqueidentifier '$.id') j ON r.id_foto = j.id WHERE r.id_registro <> @idr)
  THROW 50409, N'foto_de_otro_registro', 1;
UPDATE dbo.SPCMTFOTOS SET eliminado_en = SYSUTCDATETIME()
 WHERE id_registro = @idr AND eliminado_en IS NULL
   AND id_foto NOT IN (SELECT id FROM OPENJSON(@fotos) WITH (id uniqueidentifier '$.id'));
MERGE dbo.SPCMTFOTOS AS t
USING (SELECT id, pregunta, fila, ruta, fecha_hora, lat, lon, rumbo, numero
         FROM OPENJSON(@fotos) WITH (id uniqueidentifier '$.id', pregunta nvarchar(50) '$.pregunta', fila int '$.fila',
              ruta nvarchar(500) '$.ruta', fecha_hora datetime2(3) '$.fecha_hora', lat float '$.lat', lon float '$.lon',
              rumbo float '$.orientacion_grados', numero int '$.numero')) AS s
   ON t.id_foto = s.id
WHEN MATCHED THEN UPDATE SET pregunta = s.pregunta, fila = s.fila, ruta_almacenamiento = s.ruta, fecha_hora = s.fecha_hora,
                             lat = s.lat, lon = s.lon, orientacion_grados = s.rumbo, numero = COALESCE(s.numero, t.numero), eliminado_en = NULL
WHEN NOT MATCHED THEN INSERT (id_foto, id_registro, pregunta, fila, ruta_almacenamiento, fecha_hora, lat, lon, orientacion_grados, numero)
     VALUES (s.id, @idr, s.pregunta, s.fila, s.ruta, s.fecha_hora, s.lat, s.lon, s.rumbo, s.numero);

-- Histórico: solo ediciones hechas desde la web (@registrar) sobre un registro existente que cambian algo
IF @antes IS NOT NULL
BEGIN
${sqlInstantanea('@despues')}
  IF @antes <> ISNULL(@despues, N'')
    INSERT INTO dbo.SPCMTHISTO (id_registro, accion, usuario_email, detalle, instantanea) VALUES (@idr, @accion, @email, @detalle, @antes);
END;

COMMIT TRANSACTION;
SELECT modificado_en FROM dbo.SPCMTREGIS WHERE id_registro = @idr;
`;

export type ResultadoGuardado =
  | { tipo: 'ok'; modificado: string; respuestas: number; fotos: number }
  | { tipo: 'invalido' | 'prohibido' | 'no_encontrada' };

/** Puede tocar fichas de otros técnicos (y las ya validadas). */
const esGestor = (u: UsuarioActual): boolean => tiene(u, 'editar_fichas_ajenas');

function numeroError(e: unknown): number | undefined {
  const n = (e as { number?: unknown } | null)?.number;
  return typeof n === 'number' ? n : undefined;
}

/** Opciones internas de un guardado: restaurar una versión del histórico usa `accion`, `detalle` y `fotosBorradasOk`. */
export interface OpcionesGuardado {
  accion?: 'EDITADO' | 'RESTAURADO';
  detalle?: string;
  /** Al restaurar una versión anterior también valen las fotos quitadas después (el archivo sigue en Storage). */
  fotosBorradasOk?: boolean;
}

/**
 * Guarda un registro completo (respuestas + fotos). Orden: validar todo → comprobar permisos → subir las fotos
 * (misma ruta por foto: reintentar no duplica) → una sola transacción SQL. Si algo falla antes del SQL no queda nada
 * en la base de datos y el cliente puede reintentar.
 */
export async function guardarRegistro(
  id: string,
  usuario: UsuarioActual,
  cuerpo: unknown,
  log: (mensaje: string) => void,
  opciones: OpcionesGuardado = {},
): Promise<ResultadoGuardado> {
  const cab = leerCabecera(cuerpo);
  if (!cab) {
    log('Registro rechazado: cabecera no válida');
    return { tipo: 'invalido' };
  }
  const gestor = esGestor(usuario);

  const version = await consultar<{ estado: string; definicion_json: string | null }>(
    `SELECT estado, definicion_json FROM dbo.SPCMTVERSI WHERE id_formulario = @f AND version = @v`,
    { f: cab.id_formulario, v: cab.version },
  );
  const v = version[0];
  if (!v || !v.definicion_json || (v.estado !== 'PUBLICADA' && v.estado !== 'RETIRADA')) {
    log(`Registro rechazado: versión no disponible (${cab.id_formulario} v${cab.version})`);
    return { tipo: 'invalido' };
  }

  const previo = (
    await consultar<{ tecnico_email: string; estado: string; eliminado_en: Date | null }>(
      `SELECT tecnico_email, estado, eliminado_en FROM dbo.SPCMTREGIS WHERE id_registro = @id`,
      { id },
    )
  )[0];
  if (previo) {
    if (previo.eliminado_en) return { tipo: 'no_encontrada' };
    // A un técnico ajeno no se le revela que el id existe.
    if (!gestor && previo.tecnico_email !== usuario.email) {
      log(`Registro denegado: ${usuario.email} intenta modificar un registro de otro usuario`);
      return { tipo: 'no_encontrada' };
    }
    if (!gestor && previo.estado === 'VALIDADO') {
      log(`Registro denegado: ${usuario.email} intenta modificar un registro VALIDADO`);
      return { tipo: 'prohibido' };
    }
  } else if (!gestor) {
    const asignado = await consultar<{ x: number }>(
      `SELECT 1 AS x FROM dbo.SPCMTFOUSU a JOIN dbo.SPCMTFORMU f ON f.id_formulario = a.id_formulario
        WHERE a.id_formulario = @f AND a.email = @email AND f.activo = 1 AND f.eliminado_en IS NULL`,
      { f: cab.id_formulario, email: usuario.email },
    );
    if (asignado.length === 0) {
      log(`Registro denegado: ${usuario.email} no tiene asignado ${cab.id_formulario}`);
      return { tipo: 'prohibido' };
    }
  }

  const fotosEnNube = new Set(
    previo
      ? (
          await consultar<{ id_foto: string }>(
            // al restaurar una versión anterior también valen las fotos quitadas después (el archivo sigue en Storage)
            `SELECT id_foto FROM dbo.SPCMTFOTOS WHERE id_registro = @id AND (eliminado_en IS NULL OR @borradas = 1)`,
            { id, borradas: Boolean(opciones.fotosBorradasOk) },
          )
        ).map((f) => String(f.id_foto).toLowerCase())
      : [],
  );

  let definicion: Definicion;
  try {
    definicion = JSON.parse(v.definicion_json) as Definicion;
  } catch {
    log(`Definición ilegible: ${cab.id_formulario} v${cab.version}`);
    throw new Error('definicion_ilegible');
  }
  const val = validarRegistro(cuerpo, id, definicion, tiene(usuario, 'validar_fichas'), fotosEnNube);
  if (!val.ok) {
    log(`Registro rechazado (${usuario.email}): ${val.motivo}`);
    return { tipo: 'invalido' };
  }
  const entrada = val.valor;

  // Fotos nuevas a Storage, de 4 en 4. Si alguna falla, se lanza el error y no se toca la base de datos.
  const conDatos = entrada.fotos.filter((f) => f.datos !== null);
  for (let i = 0; i < conDatos.length; i += 4) {
    await Promise.all(
      conDatos.slice(i, i + 4).map((f) => subirBlob('fotos', f.fila.ruta.replace(/^fotos\//, ''), f.datos as Buffer, 'image/jpeg')),
    );
  }

  try {
    const filas = await consultar<{ modificado_en: Date }>(LOTE_GUARDAR_REGISTRO, {
      id,
      email: usuario.email,
      gestor,
      registrar: gestor && (opciones.accion === 'RESTAURADO' || (cuerpo as Record<string, unknown>)['origen'] === 'web'),
      accion: opciones.accion ?? 'EDITADO',
      detalle: opciones.detalle ?? null,
      reg: new TextoLargo(JSON.stringify(entrada.reg)),
      resp: new TextoLargo(JSON.stringify(entrada.respuestas)),
      fotos: new TextoLargo(JSON.stringify(entrada.fotos.map((f) => f.fila))),
    });
    const m = filas[0]?.modificado_en;
    return {
      tipo: 'ok',
      modificado: (m ? new Date(m) : new Date()).toISOString(),
      respuestas: entrada.respuestas.length,
      fotos: entrada.fotos.length,
    };
  } catch (e) {
    const n = numeroError(e);
    if (n === 50403) return { tipo: 'prohibido' };
    if (n === 50404) return { tipo: 'no_encontrada' };
    if (n === 50400 || n === 50409) {
      log(`Registro rechazado (${usuario.email}): conflicto ${n}`);
      return { tipo: 'invalido' };
    }
    throw e;
  }
}

export type ResultadoBorrado = { tipo: 'ok' | 'no_encontrada' | 'prohibido' };

/**
 * Borra un registro (borrado lógico: eliminado_en en el registro, sus respuestas y sus fotos; los archivos de Storage se conservan).
 * Lo puede hacer el gestor o el técnico que lo creó (un técnico no puede borrar uno VALIDADO). Idempotente: si ya estaba borrado, ok.
 * Si el registro no existe o es de otro, 404 (no se revela que existe).
 */
export async function borrarRegistro(id: string, usuario: UsuarioActual, log: (mensaje: string) => void): Promise<ResultadoBorrado> {
  const gestor = esGestor(usuario);
  const previo = (
    await consultar<{ tecnico_email: string; estado: string; eliminado_en: Date | null }>(
      `SELECT tecnico_email, estado, eliminado_en FROM dbo.SPCMTREGIS WHERE id_registro = @id`,
      { id },
    )
  )[0];
  if (!previo) return { tipo: 'no_encontrada' };
  if (!gestor && previo.tecnico_email !== usuario.email) {
    log(`Borrado denegado: ${usuario.email} intenta borrar un registro de otro usuario`);
    return { tipo: 'no_encontrada' };
  }
  if (previo.eliminado_en) return { tipo: 'ok' };
  if (!gestor && previo.estado === 'VALIDADO') {
    log(`Borrado denegado: ${usuario.email} intenta borrar un registro VALIDADO`);
    return { tipo: 'prohibido' };
  }
  await consultar(
    `SET XACT_ABORT ON;
     DECLARE @idr uniqueidentifier = CAST(@id AS uniqueidentifier);
     DECLARE @antes nvarchar(max) = NULL;
     BEGIN TRANSACTION;
     IF EXISTS (SELECT 1 FROM dbo.SPCMTREGIS WHERE id_registro = @idr AND eliminado_en IS NULL)
     BEGIN
${sqlInstantanea('@antes')}
       INSERT INTO dbo.SPCMTHISTO (id_registro, accion, usuario_email, instantanea) VALUES (@idr, N'BORRADO', @email, @antes);
     END;
     UPDATE dbo.SPCMTREGIS SET eliminado_en = SYSUTCDATETIME(), modificado_en = SYSUTCDATETIME() WHERE id_registro = @idr AND eliminado_en IS NULL;
     UPDATE dbo.SPCMTRESPU SET eliminado_en = SYSUTCDATETIME() WHERE id_registro = @idr AND eliminado_en IS NULL;
     UPDATE dbo.SPCMTFOTOS SET eliminado_en = SYSUTCDATETIME() WHERE id_registro = @idr AND eliminado_en IS NULL;
     COMMIT TRANSACTION;`,
    { id, email: usuario.email },
  );
  log(`Registro borrado: ${id} por ${usuario.email}`);
  return { tipo: 'ok' };
}

/**
 * Cambia el estado de varios registros a la vez (solo el gestor): COMPLETO → VALIDADO (validar) o VALIDADO → COMPLETO (reabrir).
 * Los que no están en el estado de partida (p. ej. un borrador) o están borrados se ignoran. Devuelve cuántos cambió.
 */
export async function cambiarEstado(
  ids: string[],
  estado: 'VALIDADO' | 'COMPLETO',
  usuario: UsuarioActual,
  log: (mensaje: string) => void,
): Promise<{ tipo: 'ok'; actualizados: number } | { tipo: 'prohibido' }> {
  if (!tiene(usuario, estado === 'VALIDADO' ? 'validar_fichas' : 'reabrir_fichas')) {
    log(`Cambio de estado denegado: ${usuario.email} sin permiso`);
    return { tipo: 'prohibido' };
  }
  const desde = estado === 'VALIDADO' ? 'COMPLETO' : 'VALIDADO';
  const filas = await consultar<{ n: number }>(
    `SET XACT_ABORT ON;
     BEGIN TRANSACTION;
     INSERT INTO dbo.SPCMTHISTO (id_registro, accion, usuario_email, detalle)
       SELECT id_registro, @accion, @email, @desde + N' → ' + @hasta FROM dbo.SPCMTREGIS
        WHERE eliminado_en IS NULL AND estado = @desde AND id_registro IN (SELECT CAST([value] AS uniqueidentifier) FROM OPENJSON(@ids));
     UPDATE dbo.SPCMTREGIS SET estado = @hasta, modificado_en = SYSUTCDATETIME()
      WHERE eliminado_en IS NULL AND estado = @desde AND id_registro IN (SELECT CAST([value] AS uniqueidentifier) FROM OPENJSON(@ids));
     DECLARE @n int = @@ROWCOUNT;
     COMMIT TRANSACTION;
     SELECT @n AS n;`,
    { ids: JSON.stringify(ids), desde, hasta: estado, email: usuario.email, accion: estado === 'VALIDADO' ? 'VALIDADO' : 'REABIERTO' },
  );
  const n = filas[0]?.n ?? 0;
  log(`Estado ${desde} → ${estado}: ${n} registros por ${usuario.email}`);
  return { tipo: 'ok', actualizados: n };
}

// ───────────────────────── Histórico y restauración (solo el gestor) ─────────────────────────
const MAX_HISTORIAL = 100;

/** Cómo estaba un registro en el momento de guardar la instantánea (el JSON de `sqlInstantanea`). */
export interface Instantanea {
  id_formulario: string;
  version: number;
  nombre_punto?: string | null;
  tecnico_email?: string;
  fecha_hora: string;
  lat?: number | null;
  lon?: number | null;
  altitud_m?: number | null;
  precision_m?: number | null;
  estado: string;
  respuestas?: Array<{
    id: string;
    pregunta: string;
    fila?: number | null;
    valor_opcion?: string | null;
    valor_numero?: number | null;
    valor_texto?: string | null;
    valor_fecha?: string | null;
  }>;
  fotos?: Array<{
    id: string;
    pregunta?: string | null;
    fila?: number | null;
    fecha_hora?: string | null;
    lat?: number | null;
    lon?: number | null;
    orientacion_grados?: number | null;
    numero?: number | null;
  }>;
}

export interface EntradaHistorial {
  n: number;
  accion: string;
  usuario: string;
  en: string;
  detalle: string | null;
  instantanea: Instantanea | null;
}

function leerInstantanea(t: string | null): Instantanea | null {
  if (!t) return null;
  try {
    const o: unknown = JSON.parse(t);
    return o && typeof o === 'object' ? (o as Instantanea) : null;
  } catch {
    return null;
  }
}

/** Histórico de un registro (solo el gestor), lo más reciente primero. Sigue funcionando aunque el registro esté borrado. */
export async function historialRegistro(
  id: string,
  usuario: UsuarioActual,
): Promise<{ tipo: 'prohibido' } | { tipo: 'ok'; entradas: EntradaHistorial[] }> {
  if (!tiene(usuario, 'ver_historial_ficha')) return { tipo: 'prohibido' };
  const filas = await consultar<{
    id_historial: number | string;
    accion: string;
    usuario_email: string;
    usuario_nombre: string | null;
    en: Date;
    detalle: string | null;
    instantanea: string | null;
  }>(
    `SELECT TOP (${MAX_HISTORIAL}) h.id_historial, h.accion, h.usuario_email, un.nombre AS usuario_nombre, h.en, h.detalle, h.instantanea
       FROM dbo.SPCMTHISTO h LEFT JOIN dbo.usuarios un ON un.email = h.usuario_email
      WHERE h.id_registro = @id ORDER BY h.id_historial DESC`,
    { id },
  );
  return {
    tipo: 'ok',
    entradas: filas.map((f) => ({
      n: Number(f.id_historial),
      accion: f.accion,
      usuario: f.usuario_nombre ?? f.usuario_email,
      en: new Date(f.en).toISOString(),
      detalle: f.detalle,
      instantanea: leerInstantanea(f.instantanea),
    })),
  };
}

const sinZ = <T extends string | null | undefined>(t: T): T | string => (typeof t === 'string' && !/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? `${t}Z` : t);

/** Convierte una instantánea guardada en el cuerpo de un PUT (las fechas de SQL llevan UTC sin «Z»). */
export function cuerpoDesdeInstantanea(i: Instantanea): Record<string, unknown> {
  return {
    id_formulario: i.id_formulario,
    version: i.version,
    nombre_punto: i.nombre_punto ?? null,
    fecha_hora: sinZ(i.fecha_hora),
    lat: i.lat ?? null,
    lon: i.lon ?? null,
    altitud_m: i.altitud_m ?? null,
    precision_m: i.precision_m ?? null,
    estado: i.estado,
    respuestas: (i.respuestas ?? []).map((r) => ({
      id: r.id,
      pregunta: r.pregunta,
      fila: r.fila ?? null,
      valor: r.valor_opcion ?? r.valor_numero ?? r.valor_texto ?? sinZ(r.valor_fecha) ?? null,
    })),
    fotos: (i.fotos ?? []).map((f) => ({
      id: f.id,
      pregunta: f.pregunta ?? null,
      fila: f.fila ?? null,
      fecha_hora: sinZ(f.fecha_hora) ?? null,
      lat: f.lat ?? null,
      lon: f.lon ?? null,
      orientacion_grados: f.orientacion_grados ?? null,
      numero: f.numero ?? null,
    })),
  };
}

/**
 * Vuelve a como estaba un registro antes de un cambio del histórico (solo el gestor). Es un guardado normal (se valida igual) que
 * a su vez queda en el histórico como RESTAURADO, así que restaurar también se puede deshacer.
 */
export async function restaurarVersion(id: string, n: number, usuario: UsuarioActual, log: (mensaje: string) => void): Promise<ResultadoGuardado> {
  if (!tiene(usuario, 'restaurar_fichas')) return { tipo: 'prohibido' };
  const filas = await consultar<{ instantanea: string | null }>(
    `SELECT instantanea FROM dbo.SPCMTHISTO WHERE id_registro = @id AND id_historial = @n AND instantanea IS NOT NULL AND accion <> N'BORRADO'`,
    { id, n },
  );
  const inst = leerInstantanea(filas[0]?.instantanea ?? null);
  if (!inst) return { tipo: 'no_encontrada' };
  log(`Restaurando ${id} a la versión previa al cambio ${n} (${usuario.email})`);
  return guardarRegistro(id, usuario, cuerpoDesdeInstantanea(inst), log, {
    accion: 'RESTAURADO',
    detalle: `Vuelve a como estaba antes del cambio ${n}`,
    fotosBorradasOk: true,
  });
}
