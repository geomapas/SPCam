import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { evaluarAlertas } from '../domain/alertas';
import { enviarCorreosPendientes } from '../domain/correoAlertas';
import { archivoDeFoto, desdeComoFechaSql, detalleRegistro, listarRegistros } from '../domain/lectura';
import { borrarRegistro, cambiarEstado, esUuid, guardarRegistro, historialRegistro, MAX_BYTES_REGISTRO, restaurarVersion } from '../domain/registros';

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
 * PUT /api/registros/{id} — crea o actualiza un registro COMPLETO (respuestas y fotos) en una sola operación:
 * o se guarda todo o no se guarda nada. El id es el UUID creado en el dispositivo, así que reintentar no duplica.
 * Exige el permiso «rellenar_formularios» (db/013); además, el formulario debe estar asignado (y, al editar, el registro ser del usuario).
 */
app.http('registrosGuardar', {
  methods: ['PUT'],
  authLevel: 'anonymous',
  route: 'registros/{id}',
  handler: protegida('rellenar_formularios', async (p, c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const cuerpo = await cuerpoJson(p, MAX_BYTES_REGISTRO);
    if (cuerpo === undefined) return fallo(400, 'peticion_no_valida');
    const r = await guardarRegistro(id, u, cuerpo, (m) => c.warn(m));
    switch (r.tipo) {
      case 'ok':
        await evaluarAlertas(id, (m) => c.warn(m)); // si la ficha está COMPLETA y cumple una regla, crea las alertas
        await enviarCorreosPendientes((m) => c.warn(m)); // y envía el correo a quien lo tenga activado (si el correo está configurado)
        return {
          status: 200,
          headers: SIN_CACHE,
          jsonBody: { id, modificado: r.modificado, respuestas: r.respuestas, fotos: r.fotos },
        };
      case 'invalido':
        return fallo(400, 'peticion_no_valida');
      case 'prohibido':
        return fallo(403, 'prohibido');
      case 'no_encontrada':
        return fallo(404, 'no_encontrada');
    }
  }),
});

/**
 * GET /api/registros[?desde=ISO] — lista de registros para la web del gestor (sin respuestas ni fotos). El gestor ve todos; cualquier otro
 * usuario, solo los suyos. Exige «ver_pestana_mapa» (el mismo permiso que abre el mapa).
 */
app.http('registrosListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'registros',
  handler: protegida(['ver_fichas_propias', 'ver_fichas_de_todos'], async (p, _c, u) => {
    // ?desde=<fecha ISO>: solo los registros de esa fecha en adelante (sin él, todos)
    const desde = desdeComoFechaSql(p.query.get('desde'));
    if (desde === undefined) return fallo(400, 'desde_no_valido');
    return { status: 200, headers: SIN_CACHE, jsonBody: await listarRegistros(u, desde) };
  }),
});

/** GET /api/registros/{id} — un registro con sus respuestas, fotos (sin los archivos) y la definición de su versión. */
app.http('registrosDetalle', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'registros/{id}',
  handler: protegida('ver_detalle_ficha', async (p, _c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const d = await detalleRegistro(u, id);
    return d ? { status: 200, headers: SIN_CACHE, jsonBody: d } : fallo(404, 'no_encontrada');
  }),
});

/**
 * GET /api/registros/{id}/fotos/{idFoto} — el JPEG de una foto. Va por la API (y no por un enlace directo a Storage) para que
 * solo lo vea quien puede ver el registro. Una foto no cambia nunca (su id es único), así que el navegador puede guardarla un rato.
 */
app.http('registrosFoto', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'registros/{id}/fotos/{idFoto}',
  handler: protegida('ver_detalle_ficha', async (p, _c, u) => {
    const id = p.params['id']?.toLowerCase();
    const idFoto = p.params['idFoto']?.toLowerCase();
    if (!esUuid(id) || !esUuid(idFoto)) return fallo(400, 'peticion_no_valida');
    const datos = await archivoDeFoto(u, id, idFoto);
    if (!datos) return fallo(404, 'no_encontrada');
    return { status: 200, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }, body: datos };
  }),
});

/**
 * DELETE /api/registros/{id} — borra un registro (borrado lógico). Lo hace el gestor o el técnico que lo creó.
 * Exige «eliminar_fichas». Idempotente: borrar uno ya borrado responde 204; uno que no existe (o es de otro), 404.
 */
app.http('registrosBorrar', {
  methods: ['DELETE'],
  authLevel: 'anonymous',
  route: 'registros/{id}',
  handler: protegida('eliminar_fichas', async (p, c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const r = await borrarRegistro(id, u, (m) => c.warn(m));
    switch (r.tipo) {
      case 'ok':
        return { status: 204, headers: SIN_CACHE };
      case 'prohibido':
        return fallo(403, 'prohibido');
      case 'no_encontrada':
        return fallo(404, 'no_encontrada');
    }
  }),
});

/**
 * POST /api/registros/estado — valida o reabre varios registros a la vez (solo el gestor).
 * Cuerpo: { ids: [uuid, …] (máx. 5000), estado: 'VALIDADO' | 'COMPLETO' }. Respuesta: { actualizados }.
 * Exige «ver_pestana_datos» (la pestaña desde la que se hace) y además ser gestor.
 */
app.http('registrosEstado', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'registros/estado',
  handler: protegida(['validar_fichas', 'reabrir_fichas'], async (p, c, u) => {
    const cuerpo = await cuerpoJson(p, 400_000);
    const o = cuerpo && typeof cuerpo === 'object' ? (cuerpo as Record<string, unknown>) : null;
    const ids = o?.['ids'];
    const estado = o?.['estado'];
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 5000 || !ids.every(esUuid)) return fallo(400, 'peticion_no_valida');
    if (estado !== 'VALIDADO' && estado !== 'COMPLETO') return fallo(400, 'peticion_no_valida');
    const r = await cambiarEstado(ids.map((i) => i.toLowerCase()), estado, u, (m) => c.warn(m));
    if (r.tipo === 'prohibido') return fallo(403, 'prohibido');
    return { status: 200, headers: SIN_CACHE, jsonBody: { actualizados: r.actualizados } };
  }),
});

/** GET /api/registros/{id}/historial — cambios del registro con cómo estaba antes de cada uno. Solo el gestor. */
app.http('registrosHistorial', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'registros/{id}/historial',
  handler: protegida('ver_historial_ficha', async (p, _c, u) => {
    const id = p.params['id']?.toLowerCase();
    if (!esUuid(id)) return fallo(400, 'peticion_no_valida');
    const r = await historialRegistro(id, u);
    if (r.tipo === 'prohibido') return fallo(403, 'prohibido');
    return { status: 200, headers: SIN_CACHE, jsonBody: { entradas: r.entradas } };
  }),
});

/** POST /api/registros/{id}/restaurar  { n } — vuelve a como estaba el registro antes del cambio n del histórico. Solo el gestor. */
app.http('registrosRestaurar', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'registros/{id}/restaurar',
  handler: protegida('restaurar_fichas', async (p, c, u) => {
    const id = p.params['id']?.toLowerCase();
    const cuerpo = await cuerpoJson(p, 10_000);
    const n = cuerpo && typeof cuerpo === 'object' ? (cuerpo as Record<string, unknown>)['n'] : undefined;
    if (!esUuid(id) || typeof n !== 'number' || !Number.isInteger(n) || n < 1) return fallo(400, 'peticion_no_valida');
    const r = await restaurarVersion(id, n, u, (m) => c.warn(m));
    switch (r.tipo) {
      case 'ok':
        return { status: 200, headers: SIN_CACHE, jsonBody: { id, modificado: r.modificado } };
      case 'invalido':
        return fallo(400, 'peticion_no_valida');
      case 'prohibido':
        return fallo(403, 'prohibido');
      case 'no_encontrada':
        return fallo(404, 'no_encontrada');
    }
  }),
});
