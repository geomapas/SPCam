import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import {
  cambiarFichaCapa,
  compartirCapa,
  eliminarCapa,
  esUuid,
  guardarCapa,
  leerCapa,
  limpiarCorreos,
  listarCapas,
  MAX_BYTES_CAPA,
  validarCambiosCapa,
  validarEntradaCapa,
  type FalloCapa,
  type ResultadoGuardado,
} from '../domain/capas';

const SIN_CACHE = { 'Cache-Control': 'no-store' };
const fallo = (status: number, error: string): HttpResponseInit => ({ status, headers: SIN_CACHE, jsonBody: { error } });

/** Lee el cuerpo como JSON con un tope de tamaño. */
async function cuerpoJson(p: HttpRequest, max: number): Promise<unknown | undefined> {
  const declarado = Number(p.headers.get('content-length') ?? 0);
  if (declarado > max) return undefined;
  const texto = await p.text();
  if (texto.length > max) return undefined;
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}

/** GET /api/capas — capas del proyecto del usuario (propias y compartidas con él). */
app.http('capasListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'capas',
  handler: protegida('ver_capas_proyecto', async (_p, _c, u) => ({
    status: 200,
    headers: SIN_CACHE,
    jsonBody: { capas: await listarCapas(u.email) },
  })),
});

/** Traduce el fallo de una operación sobre una capa: 404 no existe o no es tuya; 410 la eliminaste definitivamente. */
const respuestaCapa = (id: string, r: ResultadoGuardado | FalloCapa): HttpResponseInit =>
  r === 'no_encontrada'
    ? fallo(404, 'no_encontrada')
    : r === 'eliminada'
      ? fallo(410, 'eliminada')
      : { status: 200, headers: SIN_CACHE, jsonBody: { id, actualizada: r.actualizada, version_datos: r.version_datos } };

/**
 * GET /api/capas/{id} — ficha y geometrías (GeoJSON).
 * PUT /api/capas/{id} — crea o actualiza una capa propia con sus geometrías (y su estado: visible, en_panel, orden).
 * DELETE /api/capas/{id} — elimina DEFINITIVAMENTE una capa propia.
 */
app.http('capasUna', {
  methods: ['GET', 'PUT', 'DELETE'],
  authLevel: 'anonymous',
  route: 'capas/{id}',
  handler: async (peticion, contexto) =>
    protegida(
      peticion.method === 'DELETE' ? 'eliminar_capas_proyecto' : peticion.method === 'GET' ? 'ver_capas_proyecto' : 'sincronizar_capas_proyecto',
      async (p, _c, u) => {
        const id = p.params['id']?.toLowerCase();
        if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
        if (p.method === 'GET') {
          const r = await leerCapa(id, u.email);
          return r ? { status: 200, headers: SIN_CACHE, jsonBody: r } : fallo(404, 'no_encontrada');
        }
        if (p.method === 'DELETE') {
          return (await eliminarCapa(id, u.email)) ? { status: 200, headers: SIN_CACHE, jsonBody: { id } } : fallo(404, 'no_encontrada');
        }
        const entrada = validarEntradaCapa(await cuerpoJson(p, MAX_BYTES_CAPA));
        if (!entrada) return fallo(400, 'peticion_no_valida');
        return respuestaCapa(id, await guardarCapa(id, u.email, entrada));
      },
    )(peticion, contexto),
});

/**
 * POST /api/capas/{id}/ficha — cambia solo la ficha o el estado (nombre, color, opacidad, visible, en_panel, orden), sin geometrías:
 * es lo que se envía al encender/apagar, ordenar, quitar o recuperar una capa. (POST y no PATCH para no depender de CORS.)
 */
app.http('capasFicha', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'capas/{id}/ficha',
  handler: protegida('sincronizar_capas_proyecto', async (p, _c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const cambios = validarCambiosCapa(await cuerpoJson(p, 10_000));
    if (!cambios) return fallo(400, 'peticion_no_valida');
    return respuestaCapa(id, await cambiarFichaCapa(id, u.email, cambios));
  }),
});

/** POST /api/capas/{id}/compartir — { correos: [...] } comparte una capa propia con usuarios dados de alta. */
app.http('capasCompartir', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'capas/{id}/compartir',
  handler: protegida('compartir_capas_proyecto', async (p, _c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const cuerpo = (await cuerpoJson(p, 10_000)) as { correos?: unknown } | undefined;
    const correos = limpiarCorreos(cuerpo?.correos);
    if (correos.length === 0) return fallo(400, 'peticion_no_valida');
    const r = await compartirCapa(id, u.email, correos);
    return r ? { status: 200, headers: SIN_CACHE, jsonBody: r } : fallo(404, 'no_encontrada');
  }),
});
