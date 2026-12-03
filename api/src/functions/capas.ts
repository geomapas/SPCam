import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import {
  compartirCapa,
  esUuid,
  guardarCapa,
  leerCapa,
  limpiarCorreos,
  listarCapas,
  MAX_BYTES_CAPA,
  validarEntradaCapa,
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

/** GET /api/capas/{id} — ficha y geometrías (GeoJSON). PUT /api/capas/{id} — crea o actualiza una capa propia. */
app.http('capasUna', {
  methods: ['GET', 'PUT'],
  authLevel: 'anonymous',
  route: 'capas/{id}',
  handler: async (peticion, contexto) =>
    protegida(peticion.method === 'PUT' ? 'sincronizar_capas_proyecto' : 'ver_capas_proyecto', async (p, _c, u) => {
      const id = p.params['id']?.toLowerCase();
      if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
      if (p.method === 'GET') {
        const r = await leerCapa(id, u.email);
        return r ? { status: 200, headers: SIN_CACHE, jsonBody: r } : fallo(404, 'no_encontrada');
      }
      const entrada = validarEntradaCapa(await cuerpoJson(p, MAX_BYTES_CAPA));
      if (!entrada) return fallo(400, 'peticion_no_valida');
      const actualizada = await guardarCapa(id, u.email, entrada);
      return actualizada ? { status: 200, headers: SIN_CACHE, jsonBody: { id, actualizada } } : fallo(404, 'no_encontrada');
    })(peticion, contexto),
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
