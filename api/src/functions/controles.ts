import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { borrarControl, guardarControl, listarControles, MAX_BYTES_CONTROL } from '../domain/controles';
import { esUuid } from '../domain/registros';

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

/**
 * GET /api/controles — polígonos de control vigentes con sus puntos y el resumen (densidad por especie). El gestor ve todos;
 * cualquier otro usuario, los que creó o que contienen puntos suyos (y solo ve sus propios puntos). Exige «fusionar_controles».
 */
app.http('controlesListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'controles',
  handler: protegida('fusionar_controles', async (_p, _c, u) => ({
    status: 200,
    headers: SIN_CACHE,
    jsonBody: { controles: await listarControles(u) },
  })),
});

/**
 * PUT /api/controles/{id} — crea o actualiza un control (el id es el UUID creado en el dispositivo: reintentar no duplica).
 * Cuerpo: { nombre?, geometria (GeoJSON Polygon), registros: [uuid, …] (2 a 500) }. 404 si el control o algún punto no existe
 * (p. ej. un punto que aún no se envió: el móvil reintenta más tarde); 409 si algún punto ya está en otro control.
 */
app.http('controlesGuardar', {
  methods: ['PUT'],
  authLevel: 'anonymous',
  route: 'controles/{id}',
  handler: protegida('fusionar_controles', async (p, c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const cuerpo = await cuerpoJson(p, MAX_BYTES_CONTROL);
    if (cuerpo === undefined) return fallo(400, 'peticion_no_valida');
    const r = await guardarControl(id, u, cuerpo, (m) => c.warn(m));
    switch (r.tipo) {
      case 'ok':
        return { status: 200, headers: SIN_CACHE, jsonBody: { id, puntos: r.puntos } };
      case 'invalido':
        return fallo(400, 'peticion_no_valida');
      case 'no_encontrada':
        return fallo(404, 'no_encontrada');
      case 'conflicto':
        return fallo(409, 'ya_en_control');
    }
  }),
});

/** DELETE /api/controles/{id} — deshace un control (borrado lógico) y libera sus puntos. Idempotente: uno ya deshecho responde 204. */
app.http('controlesBorrar', {
  methods: ['DELETE'],
  authLevel: 'anonymous',
  route: 'controles/{id}',
  handler: protegida('fusionar_controles', async (p, c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const r = await borrarControl(id, u, (m) => c.warn(m));
    return r.tipo === 'ok' ? { status: 204, headers: SIN_CACHE } : fallo(404, 'no_encontrada');
  }),
});
