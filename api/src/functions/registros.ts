import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { esUuid, guardarRegistro, MAX_BYTES_REGISTRO } from '../domain/registros';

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
