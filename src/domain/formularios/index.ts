import { formulariosApi } from '@/data/api/formulariosApi';
import { almacenFormularios } from '@/data/local/formularios';
import { GestorFormularios } from './gestor';

/** Gestor de formularios ya conectado al almacenamiento local y a la nube. La UI usa esto. */
export function crearGestorFormularios(): GestorFormularios {
  return new GestorFormularios(almacenFormularios, formulariosApi);
}

export { GestorFormularios } from './gestor';
export { indexar, valorVacio, validar, recalcular, bloqueVisible, preguntaVisible, opcionesDe, filaVacia, nuevoUid, idControl } from './motor';
export type { Indice } from './motor';
export type * from './tipos';
