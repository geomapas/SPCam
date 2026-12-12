import { formulariosApi } from '@/data/api/formulariosApi';
import { registrosApi } from '@/data/api/registrosApi';
import { almacenFormularios } from '@/data/local/formularios';
import { GestorFormularios } from './gestor';

/** Gestor de formularios ya conectado al almacenamiento local y a la nube. La UI usa esto. */
export function crearGestorFormularios(): GestorFormularios {
  return new GestorFormularios(almacenFormularios, formulariosApi, registrosApi);
}

export { GestorFormularios, ErrorEnvio } from './gestor';
export type { ResultadoEnvio } from './gestor';
export { indexar, valorVacio, validar, recalcular, bloqueVisible, preguntaVisible, opcionesDe, filaVacia, nuevoUid, idControl } from './motor';
export type { Indice } from './motor';
export { poligonoATexto, textoAPoligono, problemaDePoligono } from './geometria';
export type * from './tipos';
