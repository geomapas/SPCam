import '@/ui/shared/tema';
import { exigirSesion } from '@/ui/shared/pantallaLogin';

// Primero el acceso (con sesión guardada entra sin conexión); después se monta la app.
void exigirSesion().then(() => import('./app'));
