import { iconoRegla } from '@/ui/shared/iconos';
import { crearBotonModulo } from './botonesBarra';

export interface ModuloHerramientas {
  /** Contenedor para la barra (solo se ve en la pestaña del mapa). */
  elemento: HTMLElement;
  botonMedir: HTMLButtonElement;
  /** Marca «Medir» como activa o no (relleno de acento, como la pestaña activa). */
  marcarMedir(activa: boolean): void;
}

/**
 * Módulo «Herramientas» de la barra superior (centro): las herramientas van directamente como botones.
 * Cada herramienta nueva es un botón más con `crearBotonModulo`. De momento solo «Medir».
 */
export function crearModuloHerramientas(): ModuloHerramientas {
  const elemento = document.createElement('div');
  elemento.className = 'segmentado g-modulo';
  elemento.setAttribute('role', 'group');
  elemento.setAttribute('aria-label', 'Herramientas');

  const medir = crearBotonModulo({ rotulo: 'Medir', icono: iconoRegla(16) });
  elemento.append(medir.boton);

  return {
    elemento,
    botonMedir: medir.boton,
    marcarMedir(activa) {
      medir.boton.setAttribute('aria-pressed', String(activa));
    },
  };
}
