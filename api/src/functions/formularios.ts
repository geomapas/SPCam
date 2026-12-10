import { app } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { formulariosAsignados } from '../domain/formularios';

/**
 * GET /api/formularios — formularios asignados al usuario, con la definición de su última versión publicada.
 * Exige el permiso «rellenar_formularios» (db/013); además solo devuelve los formularios asignados (SPCMTFOUSU).
 */
app.http('formulariosListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'formularios',
  handler: protegida('rellenar_formularios', async (_p, _c, u) => ({
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
    jsonBody: { formularios: await formulariosAsignados(u.email) },
  })),
});
