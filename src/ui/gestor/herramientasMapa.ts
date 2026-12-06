import { iconoRegla } from '@/ui/shared/iconos';
import { crearBotonModulo } from './botonesBarra';

/** Icono «Zoom a caja»: cuatro esquinas de un marco (mismo tamaño y color que los iconos Phosphor de la barra). */
const iconoZoomCaja = (s = 16): string =>
  `<svg width="${s}" height="${s}" viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M88 40H56a16 16 0 0 0-16 16v32M168 40h32a16 16 0 0 1 16 16v32M216 168v32a16 16 0 0 1-16 16h-32M88 216H56a16 16 0 0 1-16-16v-32"/><rect x="104" y="104" width="48" height="48" rx="6"/></svg>`;

export interface ModuloHerramientas {
  /** Contenedor para la barra (solo se ve en la pestaña del mapa). */
  elemento: HTMLElement;
  botonMedir: HTMLButtonElement;
  /** Marca «Medir» como activa o no (relleno de acento, como la pestaña activa). */
  marcarMedir(activa: boolean): void;
  botonZoomCaja: HTMLButtonElement;
  /** Marca «Zoom a caja» como activa o no mientras espera que se dibuje la caja. */
  marcarZoomCaja(activa: boolean): void;
}

/**
 * Módulo «Herramientas» de la barra superior (centro): las herramientas van directamente como botones.
 * Cada herramienta nueva es un botón más con `crearBotonModulo`. De momento «Medir» y «Zoom a caja».
 */
export function crearModuloHerramientas(): ModuloHerramientas {
  const elemento = document.createElement('div');
  elemento.className = 'segmentado g-modulo';
  elemento.setAttribute('role', 'group');
  elemento.setAttribute('aria-label', 'Herramientas');

  const medir = crearBotonModulo({ rotulo: 'Medir', icono: iconoRegla(16) });
  const zoomCaja = crearBotonModulo({ rotulo: 'Zoom a caja', icono: iconoZoomCaja(16) });
  elemento.append(medir.boton, zoomCaja.boton);

  return {
    elemento,
    botonMedir: medir.boton,
    marcarMedir(activa) {
      medir.boton.setAttribute('aria-pressed', String(activa));
    },
    botonZoomCaja: zoomCaja.boton,
    marcarZoomCaja(activa) {
      zoomCaja.boton.setAttribute('aria-pressed', String(activa));
    },
  };
}
