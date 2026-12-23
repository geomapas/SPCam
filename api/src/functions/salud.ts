import { app, type HttpRequest, type HttpResponseInit, type InvocationContext } from '@azure/functions';

const VERSION = '0.25.0';

/**
 * GET /api/salud — comprobación de que la API está viva.
 * No toca base de datos ni Storage y no devuelve ningún dato interno (solo estado, versión y hora).
 */
export async function salud(_peticion: HttpRequest, _contexto: InvocationContext): Promise<HttpResponseInit> {
  return {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
    jsonBody: {
      estado: 'ok',
      servicio: 'spcam-api',
      version: VERSION,
      hora_utc: new Date().toISOString(),
    },
  };
}

app.http('salud', {
  methods: ['GET'],
  authLevel: 'anonymous', // Sin login todavía; se cerrará con la validación del token de Entra
  route: 'salud',
  handler: salud,
});
