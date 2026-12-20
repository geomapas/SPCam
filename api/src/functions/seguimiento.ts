import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { esUuid } from '../domain/registros';
import { eliminarTrack, gpxDeTrack, guardarPosicion, guardarTrack, listarPosiciones, listarTracks, MAX_BYTES_TRACK } from '../domain/seguimiento';

const SIN_CACHE = { 'Cache-Control': 'no-store' };
const fallo = (status: number, error: string): HttpResponseInit => ({ status, headers: SIN_CACHE, jsonBody: { error } });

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

/**
 * PUT /api/tracks/{id} — sube un track cerrado: `{nombre, inicio, fin, distancia_m, gpx}`. Idempotente por UUID. Exige «grabar_recorridos».
 * DELETE /api/tracks/{id} — borra un track (borrado lógico): el gestor cualquiera; otro usuario, solo los suyos. Exige «eliminar_recorridos».
 */
app.http('tracksGuardar', {
  methods: ['PUT', 'DELETE'],
  authLevel: 'anonymous',
  route: 'tracks/{id}',
  handler: async (peticion, contexto) =>
    protegida(peticion.method === 'DELETE' ? 'eliminar_recorridos' : 'grabar_recorridos', async (p, c, u) => {
      const id = p.params['id']?.toLowerCase();
      if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
      if (p.method === 'DELETE') {
        return (await eliminarTrack(u, id)) ? { status: 200, headers: SIN_CACHE, jsonBody: { id, eliminado: true } } : fallo(404, 'no_encontrada');
      }
      const cuerpo = await cuerpoJson(p, MAX_BYTES_TRACK + 100_000);
      if (cuerpo === undefined) return fallo(400, 'peticion_no_valida');
      const r = await guardarTrack(id, u, cuerpo, (m) => c.warn(m));
      if (r.tipo !== 'ok') return r.tipo === 'invalido' ? fallo(400, 'peticion_no_valida') : fallo(404, 'no_encontrada');
      return { status: 200, headers: SIN_CACHE, jsonBody: { id, puntos: r.puntos } };
    })(peticion, contexto),
});

/** GET /api/tracks — lista de tracks (sin los puntos). El gestor ve todos; otro usuario, solo los suyos. */
app.http('tracksListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'tracks',
  handler: protegida('ver_recorridos_guardados', async (_p, _c, u) => ({ status: 200, headers: SIN_CACHE, jsonBody: await listarTracks(u) })),
});

/** GET /api/tracks/{id}/gpx — el GPX de un track. */
app.http('tracksGpx', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'tracks/{id}/gpx',
  handler: protegida('ver_recorridos_guardados', async (p, _c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const datos = await gpxDeTrack(u, id);
    if (!datos) return fallo(404, 'no_encontrada');
    return { status: 200, headers: { 'Content-Type': 'application/gpx+xml', 'Cache-Control': 'private, max-age=3600' }, body: datos };
  }),
});

/** PUT /api/posicion — la última posición del propio técnico: `{lat, lon, t, precision_m?, grabando?}`. Exige «grabar_recorridos». */
app.http('posicionGuardar', {
  methods: ['PUT'],
  authLevel: 'anonymous',
  route: 'posicion',
  handler: protegida('grabar_recorridos', async (p, _c, u) => {
    const cuerpo = await cuerpoJson(p, 2_000);
    if (cuerpo === undefined || !(await guardarPosicion(u, cuerpo))) return fallo(400, 'peticion_no_valida');
    return { status: 204, headers: SIN_CACHE };
  }),
});

/** GET /api/posiciones — la última posición de cada técnico. Solo el gestor. */
app.http('posicionesListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'posiciones',
  handler: protegida('ver_posiciones_otros', async (_p, _c, u) => {
    const lista = await listarPosiciones(u);
    return lista ? { status: 200, headers: SIN_CACHE, jsonBody: { posiciones: lista } } : fallo(403, 'prohibido');
  }),
});
