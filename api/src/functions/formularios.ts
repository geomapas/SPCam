import { app } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { formulariosAsignados } from '../domain/formularios';

/**
 * GET /api/formularios — formularios asignados al usuario, con la definición de su última versión publicada.
 * Sin permiso concreto: lo que limita el acceso es la asignación (SPCMTFOUSU). El permiso de «rellenar
 * formularios» se añadirá con la pantalla del móvil (paso 3b).
 */
app.http('formulariosListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'formularios',
  handler: protegida(null, async (_p, _c, u) => ({
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
    jsonBody: { formularios: await formulariosAsignados(u.email) },
  })),
});
