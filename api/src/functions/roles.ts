import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { fijarPermisoDeRol, leerRolesYPermisos } from '../domain/roles';

const SIN_CACHE = { 'Cache-Control': 'no-store' };
const fallo = (status: number, error: string): HttpResponseInit => ({ status, headers: SIN_CACHE, jsonBody: { error } });

async function cuerpoJson(p: HttpRequest): Promise<unknown | undefined> {
  try {
    const t = await p.text();
    if (t.length > 2000) return undefined;
    return JSON.parse(t);
  } catch {
    return undefined;
  }
}

/**
 * GET /api/roles-permisos — roles y qué permisos tiene concedidos cada uno. Solo el superusuario (se asigna por SQL).
 * PUT /api/roles-permisos `{ rol, permiso, concedido }` — concede o quita un permiso a un rol. Solo el superusuario.
 * Los permisos «solo superusuario» (todo lo de la pestaña Gestión) no se pueden conceder a ningún rol.
 */
app.http('rolesPermisos', {
  methods: ['GET', 'PUT'],
  authLevel: 'anonymous',
  route: 'roles-permisos',
  handler: protegida(null, async (p, _c, u) => {
    if (!u.esSuperusuario) return fallo(403, 'prohibido');
    if (p.method === 'GET') return { status: 200, headers: SIN_CACHE, jsonBody: await leerRolesYPermisos() };
    const c = await cuerpoJson(p);
    if (!c || typeof c !== 'object') return fallo(400, 'peticion_no_valida');
    const { rol, permiso, concedido } = c as Record<string, unknown>;
    if (typeof rol !== 'string' || typeof permiso !== 'string' || typeof concedido !== 'boolean') return fallo(400, 'peticion_no_valida');
    const r = await fijarPermisoDeRol(rol, permiso, concedido);
    if (r === 'no_encontrado') return fallo(404, 'no_encontrada');
    if (r === 'bloqueado') return fallo(409, 'permiso_bloqueado');
    return { status: 200, headers: SIN_CACHE, jsonBody: { rol, permiso, concedido } };
  }),
});
