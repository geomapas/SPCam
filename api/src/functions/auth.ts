import { app, type HttpRequest, type HttpResponseInit, type InvocationContext } from '@azure/functions';
import { protegida } from '../auth/sesion';
import { actualizarUsuario, cerrarSesionServidor, crearUsuario, iniciarSesion, listarUsuarios, renovarAcceso } from '../domain/cuentas';

const SIN_CACHE = { 'Cache-Control': 'no-store' };
const fallo = (status: number, error: string): HttpResponseInit => ({ status, headers: SIN_CACHE, jsonBody: { error } });

async function cuerpoJson(p: HttpRequest): Promise<unknown> {
  try {
    const t = await p.text();
    return t.length > 4000 ? undefined : JSON.parse(t);
  } catch {
    return undefined;
  }
}
const campo = (o: unknown, k: string): unknown => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined);

/** Las rutas de acceso son anónimas por naturaleza (aún no hay sesión): todo error es genérico. */
function anonima(nombre: string, ruta: string, manejador: (p: HttpRequest, c: InvocationContext) => Promise<HttpResponseInit>): void {
  app.http(nombre, {
    methods: ['POST'],
    authLevel: 'anonymous',
    route: ruta,
    handler: async (p, c) => {
      try {
        return await manejador(p, c);
      } catch (e) {
        c.error(e);
        return fallo(500, 'error_interno');
      }
    },
  });
}

/** POST /api/auth/login `{email, password}` → `{access_token, refresh_token, expires_in}` */
anonima('authLogin', 'auth/login', async (p, c) => {
  const o = await cuerpoJson(p);
  const r = await iniciarSesion(campo(o, 'email'), campo(o, 'password'), (m) => c.warn(m));
  return r ? { status: 200, headers: SIN_CACHE, jsonBody: r } : fallo(401, 'credenciales_incorrectas');
});

/** POST /api/auth/refresh `{refresh_token}` → acceso nuevo */
anonima('authRefresh', 'auth/refresh', async (p) => {
  const r = await renovarAcceso(campo(await cuerpoJson(p), 'refresh_token'));
  return r ? { status: 200, headers: SIN_CACHE, jsonBody: r } : fallo(401, 'no_autorizado');
});

/** POST /api/auth/logout `{refresh_token}` — revoca la sesión del dispositivo */
anonima('authLogout', 'auth/logout', async (p) => {
  await cerrarSesionServidor(campo(await cuerpoJson(p), 'refresh_token'));
  return { status: 204, headers: SIN_CACHE };
});

// ───────────── Usuarios: solo el superusuario (además del permiso «gestionar_roles») ─────────────
const HTTP: Record<'invalido' | 'existe' | 'no_encontrado' | 'prohibido', [number, string]> = {
  invalido: [400, 'peticion_no_valida'],
  existe: [409, 'ya_existe'],
  no_encontrado: [404, 'no_encontrada'],
  prohibido: [403, 'prohibido'],
};
const respuesta = (r: 'ok' | keyof typeof HTTP): HttpResponseInit => (r === 'ok' ? { status: 204, headers: SIN_CACHE } : fallo(...HTTP[r]));

/** GET /api/usuarios */
app.http('usuariosListar', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'usuarios',
  handler: protegida('gestionar_roles', async (_p, _c, u) =>
    u.esSuperusuario ? { status: 200, headers: SIN_CACHE, jsonBody: { usuarios: await listarUsuarios() } } : fallo(403, 'prohibido'),
  ),
});

/** POST /api/usuarios `{email, nombre, rol, password}` */
app.http('usuariosCrear', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'usuarios',
  handler: protegida('gestionar_roles', async (p, _c, u) => {
    if (!u.esSuperusuario) return fallo(403, 'prohibido');
    return respuesta(await crearUsuario(await cuerpoJson(p)));
  }),
});

/** PUT /api/usuarios/{email} `{nombre?, rol?, activo?, password?}` */
app.http('usuariosActualizar', {
  methods: ['PUT'],
  authLevel: 'anonymous',
  route: 'usuarios/{email}',
  handler: protegida('gestionar_roles', async (p, _c, u) => {
    if (!u.esSuperusuario) return fallo(403, 'prohibido');
    const email = p.params['email'];
    if (!email) return fallo(400, 'peticion_no_valida');
    return respuesta(await actualizarUsuario(u, decodeURIComponent(email), await cuerpoJson(p)));
  }),
});
