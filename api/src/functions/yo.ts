import { app } from '@azure/functions';
import { protegida } from '../auth/sesion';

/** GET /api/yo — quién soy según el servidor: correo, rol y permisos concedidos. */
app.http('yo', {
  methods: ['GET'],
  authLevel: 'anonymous', // la identidad la valida `protegida` con el token de Entra
  route: 'yo',
  handler: protegida(null, async (_peticion, _contexto, usuario) => ({
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
    jsonBody: {
      email: usuario.email,
      nombre: usuario.nombre,
      rol: usuario.rol,
      es_superusuario: usuario.esSuperusuario,
      codigo: usuario.codigo,
      permisos: usuario.permisos,
    },
  })),
});
