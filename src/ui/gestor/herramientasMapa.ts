import { iconoControl, iconoRegla, iconoZoomCaja } from '@/ui/shared/iconos';
import { crearBotonModulo } from './botonesBarra';

/** Tamaño de los iconos de la barra (px): grandes, para que se distingan los dibujos. */
const TAM_ICONO = 24;

export interface ModuloHerramientas {
  /** Contenedor para la barra (solo se ve en la pestaña del mapa). Solo iconos: el nombre queda en `title` y `aria-label`. */
  elemento: HTMLElement;
  botonMedir: HTMLButtonElement;
  /** Marca «Medir» como activa o no (relleno de acento, como la pestaña activa). */
  marcarMedir(activa: boolean): void;
  botonControl: HTMLButtonElement;
  /** Marca «Control» (unir puntos) como activa o no mientras se dibuja el contorno. */
  marcarControl(activa: boolean): void;
  botonZoomCaja: HTMLButtonElement;
  /** Marca «Zoom a caja» como activa o no mientras espera que se dibuje la caja. */
  marcarZoomCaja(activa: boolean): void;
}

/**
 * Módulo «Herramientas» de la barra superior (centro): las herramientas van directamente como botones.
 * Cada herramienta nueva es un botón más con `crearBotonModulo`. De momento «Medir», «Control» (unir puntos) y «Zoom a caja».
 */
export function crearModuloHerramientas(): ModuloHerramientas {
  const elemento = document.createElement('div');
  elemento.className = 'g-herr g-modulo'; // sin fondo propio: va dentro del banner de herramientas, ajustes y usuario
  elemento.setAttribute('role', 'group');
  elemento.setAttribute('aria-label', 'Herramientas');

  const medir = crearBotonModulo({ rotulo: 'Medir', icono: iconoRegla(TAM_ICONO) });
  const control = crearBotonModulo({ rotulo: 'Control (unir puntos)', icono: iconoControl(TAM_ICONO) });
  const zoomCaja = crearBotonModulo({ rotulo: 'Zoom a caja', icono: iconoZoomCaja(TAM_ICONO) });
  elemento.append(medir.boton, control.boton, zoomCaja.boton);

  return {
    elemento,
    botonMedir: medir.boton,
    marcarMedir(activa) {
      medir.boton.setAttribute('aria-pressed', String(activa));
    },
    botonControl: control.boton,
    marcarControl(activa) {
      control.boton.setAttribute('aria-pressed', String(activa));
    },
    botonZoomCaja: zoomCaja.boton,
    marcarZoomCaja(activa) {
      zoomCaja.boton.setAttribute('aria-pressed', String(activa));
    },
  };
}
