export interface HudMapa {
  /** Selector de mapa base (abajo a la derecha) y su ancla. */
  botonBase: HTMLButtonElement;
  anclajeBase: HTMLElement;
  /** Pone la miniatura y el rótulo del mapa base elegido. */
  pintarBase(svg: string, rotulo: string): void;
}

/**
 * Lo único que flota sobre el mapa en la pestaña «Mapa»: el selector de mapa base, abajo a la derecha.
 * Capas, Filtros y las herramientas viven en la barra superior (`escritorio.ts`).
 */
export function montarHudMapa(): HudMapa {
  const base = document.createElement('div');
  base.className = 'g-base';
  base.id = 'g-ancla-base';
  base.innerHTML = `<button type="button" class="dock-base" id="g-btn-base" aria-label="Cambiar mapa base"><span class="dock-base-miniatura"></span><span class="dock-base-texto"></span></button>`;
  document.body.append(base);

  const mini = base.querySelector<HTMLElement>('.dock-base-miniatura')!;
  const texto = base.querySelector<HTMLElement>('.dock-base-texto')!;
  return {
    botonBase: base.querySelector<HTMLButtonElement>('#g-btn-base')!,
    anclajeBase: base,
    pintarBase(svg, rotulo) {
      mini.innerHTML = svg;
      texto.textContent = rotulo;
    },
  };
}
