import { controlesApi } from '@/data/api/controlesApi';
import { almacenControles } from '@/data/local/controles';
import type { OrigenFichas } from './gestor';
import { GestorControles } from './gestor';

/** Gestor de controles ya conectado al almacenamiento local y a la nube. La app del técnico usa esto. */
export function crearGestorControles(fichas: OrigenFichas): GestorControles {
  return new GestorControles(almacenControles, controlesApi, fichas);
}

export { GestorControles } from './gestor';
export { centroDe, nombreRodal, nombreSugerido, puntoEnPoligono, puntosDentro } from './geometria';
export type * from './tipos';
