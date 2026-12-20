import { app, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { fijarAsignacion, leerEntradaAsignacion, tablaAsignaciones } from '../domain/asignaciones';

const SIN_CACHE = { 'Cache-Control': 'no-store' };
const fallo = (status: number, error: string): HttpResponseInit => ({ status, headers: SIN_CACHE, jsonBody: { error } });

/** GET /api/asignaciones — formularios activos, técnicos/colaboradores activos y qué formulario tiene cada uno. Exige «asignar_formularios». */
app.http('asignacionesListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'asignaciones',
  handler: protegida('asignar_formularios', async () => ({ status: 200, headers: SIN_CACHE, jsonBody: await tablaAsignaciones() })),
});

/** PUT /api/asignaciones — { id_formulario, email, asignado } asigna o quita un formulario (idempotente). 404 si no existe el formulario o el usuario. */
app.http('asignacionesFijar', {
  methods: ['PUT'],
  authLevel: 'anonymous',
  route: 'asignaciones',
  handler: protegida('asignar_formularios', async (p) => {
    let cuerpo: unknown;
    try {
      const t = await p.text();
      if (t.length > 2000) return fallo(400, 'peticion_no_valida');
      cuerpo = JSON.parse(t);
    } catch {
      return fallo(400, 'peticion_no_valida');
    }
    const e = leerEntradaAsignacion(cuerpo);
    if (!e) return fallo(400, 'peticion_no_valida');
    const r = await fijarAsignacion(e);
    return r.tipo === 'ok' ? { status: 200, headers: SIN_CACHE, jsonBody: { ...e } } : fallo(404, 'no_encontrada');
  }),
});
