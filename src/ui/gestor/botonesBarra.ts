import { iconoCapas, iconoFiltros, iconoUsuarios } from '@/ui/shared/iconos';

/**
 * Botón de un módulo de la barra superior. Tiene el mismo formato que las pestañas (Mapa · Base de datos · Gestión):
 * activo = relleno de acento y texto «sobre acento». Con la barra estrecha solo se ven los iconos (el rótulo queda en `title`).
 */
export function crearBotonModulo(opts: { rotulo: string; icono: string; chip?: { ambar?: boolean } }): {
  boton: HTMLButtonElement;
  chip: HTMLElement | null;
} {
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'seg-opcion g-tab';
  boton.title = opts.rotulo;
  boton.setAttribute('aria-label', opts.rotulo);
  boton.setAttribute('aria-pressed', 'false');
  boton.innerHTML = `${opts.icono}<span class="g-mod-texto"></span>`;
  boton.querySelector('.g-mod-texto')!.textContent = opts.rotulo;
  let chip: HTMLElement | null = null;
  if (opts.chip) {
    chip = document.createElement('span');
    chip.className = opts.chip.ambar ? 'hud-chip hud-chip-ambar' : 'hud-chip';
    chip.textContent = '0';
    boton.append(chip);
  }
  return { boton, chip };
}

export interface ModuloPaneles {
  /** Contenedor para la barra (solo se ve en la pestaña del mapa). */
  elemento: HTMLElement;
  botonCapas: HTMLButtonElement;
  botonFiltros: HTMLButtonElement;
  /** Botón «Técnicos» (recorridos y posiciones); oculto si no hay nada que mostrar. */
  botonTecnicos: HTMLButtonElement;
  /** Número de capas visibles que se muestra en el botón «Capas». */
  fijarCapasVisibles(n: number): void;
  /** Número de filtros activos que se muestra en el botón «Filtros» (0 = sin número). */
  fijarFiltrosActivos(n: number): void;
}

/** Módulo «Capas | Técnicos | Filtros» de la barra superior: cada botón abre y cierra su panel lateral, de forma independiente. */
export function crearModuloPaneles(): ModuloPaneles {
  const elemento = document.createElement('div');
  elemento.className = 'segmentado g-modulo';
  elemento.setAttribute('role', 'group');
  elemento.setAttribute('aria-label', 'Paneles del mapa');

  const capas = crearBotonModulo({ rotulo: 'Capas', icono: iconoCapas(16), chip: {} });
  const filtros = crearBotonModulo({ rotulo: 'Filtros', icono: iconoFiltros(16), chip: { ambar: true } });
  filtros.chip!.hidden = true;
  const tecnicos = crearBotonModulo({ rotulo: 'Técnicos', icono: iconoUsuarios(16) });
  elemento.append(capas.boton, tecnicos.boton, filtros.boton);

  return {
    elemento,
    botonCapas: capas.boton,
    botonFiltros: filtros.boton,
    botonTecnicos: tecnicos.boton,
    fijarCapasVisibles(n) {
      capas.chip!.textContent = String(n);
    },
    fijarFiltrosActivos(n) {
      filtros.chip!.textContent = String(n);
      filtros.chip!.hidden = n === 0;
    },
  };
}
