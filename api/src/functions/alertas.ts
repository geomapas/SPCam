import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import {
  borrarRegla,
  descartarAlerta,
  descartarTodas,
  esGestor,
  guardarDestinatario,
  guardarRegla,
  leerConfig,
  leerEntradaDestinatario,
  leerEntradaRegla,
  listarAlertas,
  listarUmbrales,
} from '../domain/alertas';
import { esUuid } from '../domain/registros';

const SIN_CACHE = { 'Cache-Control': 'no-store' };
const fallo = (status: number, error: string): HttpResponseInit => ({ status, headers: SIN_CACHE, jsonBody: { error } });

async function cuerpoJson(p: HttpRequest): Promise<unknown | undefined> {
  try {
    const t = await p.text();
    if (t.length > 4000) return undefined;
    return JSON.parse(t);
  } catch {
    return undefined;
  }
}

/** GET /api/alertas — mis alertas pendientes. DELETE /api/alertas — descarta todas las mías (no toca las fichas). */
app.http('alertasMias', {
  methods: ['GET', 'DELETE'],
  authLevel: 'anonymous',
  route: 'alertas',
  handler: protegida(null, async (p, _c, u) => {
    if (p.method === 'DELETE') return { status: 200, headers: SIN_CACHE, jsonBody: { descartadas: await descartarTodas(u) } };
    return { status: 200, headers: SIN_CACHE, jsonBody: { alertas: await listarAlertas(u) } };
  }),
});

/** DELETE /api/alertas/{id} — descarta una alerta mía (idempotente). */
app.http('alertasDescartar', {
  methods: ['DELETE'],
  authLevel: 'anonymous',
  route: 'alertas/{id}',
  handler: protegida(null, async (p, _c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    await descartarAlerta(u, id);
    return { status: 200, headers: SIN_CACHE, jsonBody: { id } };
  }),
});

/** GET /api/alertas-umbrales — reglas activas (formulario, pregunta, condición, umbral): el móvil pinta en rojo el campo que las cumple. */
app.http('alertasUmbrales', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'alertas-umbrales',
  handler: protegida(null, async () => ({ status: 200, headers: SIN_CACHE, jsonBody: { umbrales: await listarUmbrales() } })),
});

/** GET /api/alertas-config — reglas, destinatarios posibles y campos numéricos de cada formulario (solo gestor). */
app.http('alertasConfig', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'alertas-config',
  handler: protegida(null, async (_p, _c, u) => (esGestor(u) ? { status: 200, headers: SIN_CACHE, jsonBody: await leerConfig() } : fallo(403, 'prohibido'))),
});

/** PUT /api/alertas-reglas — crea (sin id_regla) o actualiza una regla. DELETE /api/alertas-reglas?id=N la borra. Solo gestor. */
app.http('alertasReglas', {
  methods: ['PUT', 'DELETE'],
  authLevel: 'anonymous',
  route: 'alertas-reglas',
  handler: protegida(null, async (p, _c, u) => {
    if (!esGestor(u)) return fallo(403, 'prohibido');
    if (p.method === 'DELETE') {
      const id = Number(p.query.get('id'));
      if (!Number.isInteger(id) || id < 1) return fallo(400, 'peticion_no_valida');
      await borrarRegla(id);
      return { status: 200, headers: SIN_CACHE, jsonBody: { id } };
    }
    const e = leerEntradaRegla(await cuerpoJson(p));
    if (!e) return fallo(400, 'peticion_no_valida');
    const r = await guardarRegla(e);
    return r.tipo === 'ok' ? { status: 200, headers: SIN_CACHE, jsonBody: { id_regla: r.id_regla } } : fallo(404, 'no_encontrada');
  }),
});

/** PUT /api/alertas-destinatarios — { email, activo, por_correo, por_push }. Solo gestor. */
app.http('alertasDestinatarios', {
  methods: ['PUT'],
  authLevel: 'anonymous',
  route: 'alertas-destinatarios',
  handler: protegida(null, async (p, _c, u) => {
    if (!esGestor(u)) return fallo(403, 'prohibido');
    const e = leerEntradaDestinatario(await cuerpoJson(p));
    if (!e) return fallo(400, 'peticion_no_valida');
    const r = await guardarDestinatario(e);
    return r.tipo === 'ok' ? { status: 200, headers: SIN_CACHE, jsonBody: e } : fallo(404, 'no_encontrada');
  }),
});
