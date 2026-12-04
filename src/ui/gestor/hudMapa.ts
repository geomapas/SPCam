import { iconoCapas, iconoFiltros, iconoLlave } from '@/ui/shared/iconos';

export interface HudMapa {
  /** Botón «Capas» y el hueco donde se apila su panel desplegable (debajo de Herramientas si ambos están abiertos). */
  botonCapas: HTMLButtonElement;
  anclajeCapas: HTMLElement;
  /** Botón «Herramientas» y el hueco de su panel (siempre encima del de Capas). */
  botonHerramientas: HTMLButtonElement;
  anclajeHerramientas: HTMLElement;
  /** Hueco del panel de medición: justo debajo del de Herramientas y encima del de Capas. */
  anclajeMedicion: HTMLElement;
  /** Botón «Filtros»: abre y cierra el panel de la derecha. */
  botonFiltros: HTMLButtonElement;
  /** Selector de mapa base (abajo a la derecha) y su ancla. */
  botonBase: HTMLButtonElement;
  anclajeBase: HTMLElement;
  /** Número de capas visibles que se muestra en el botón «Capas». */
  fijarCapasVisibles(n: number): void;
  /** Número de filtros activos que se muestra en el botón «Filtros» (0 = sin número). */
  fijarFiltrosActivos(n: number): void;
  /** Marca el botón «Filtros» como abierto o cerrado. */
  marcarFiltros(abierto: boolean): void;
  /** Pone la miniatura y el rótulo del mapa base elegido. */
  pintarBase(svg: string, rotulo: string): void;
}

/**
 * Interfaz flotante de la pestaña «Mapa»: arriba a la izquierda los botones Capas · Herramientas · Filtros,
 * y abajo a la derecha el selector de mapa base. Los paneles de Herramientas y Capas se apilan justo debajo de la fila
 * de botones con su misma anchura, en este orden: Herramientas, panel de medición (si se está midiendo) y Capas.
 * Si hay varios abiertos, los de abajo bajan para dejar sitio.
 */
export function montarHudMapa(opts: { alFiltros: () => void }): HudMapa {
  const hud = document.createElement('div');
  hud.className = 'g-hud';
  hud.innerHTML = `
    <div class="g-hud-fila">
      <div class="g-hud-item">
        <button type="button" class="pildora-hud" id="g-btn-capas" aria-label="Capas">
          <span class="pildora-icono" style="--pildora-icono:var(--acento-tinta)">${iconoCapas(16)}</span>Capas<span class="hud-chip" id="g-n-capas">0</span>
        </button>
      </div>
      <div class="g-hud-item">
        <button type="button" class="pildora-hud" id="g-btn-herramientas" aria-label="Herramientas">
          <span class="pildora-icono" style="--pildora-icono:var(--cielo)">${iconoLlave(16)}</span>Herramientas
        </button>
      </div>
      <div class="g-hud-item">
        <button type="button" class="pildora-hud" id="g-btn-filtros" aria-label="Filtros" aria-pressed="true">
          <span class="pildora-icono" style="--pildora-icono:var(--ambar-vivo)">${iconoFiltros(16)}</span>Filtros<span class="hud-chip hud-chip-ambar" id="g-n-filtros" hidden>0</span>
        </button>
      </div>
    </div>
    <div class="g-hud-paneles">
      <div class="g-hud-slot" id="g-slot-herramientas"></div>
      <div class="g-hud-slot" id="g-slot-medicion"></div>
      <div class="g-hud-slot" id="g-slot-capas"></div>
    </div>`;
  const base = document.createElement('div');
  base.className = 'g-base';
  base.id = 'g-ancla-base';
  base.innerHTML = `<button type="button" class="dock-base" id="g-btn-base" aria-label="Cambiar mapa base"><span class="dock-base-miniatura"></span><span class="dock-base-texto"></span></button>`;
  document.body.append(hud, base);

  const q = <T extends HTMLElement>(sel: string, raiz: ParentNode = document) => raiz.querySelector<T>(sel)!;
  const botonFiltros = q<HTMLButtonElement>('#g-btn-filtros', hud);
  botonFiltros.addEventListener('click', opts.alFiltros);
  const nCapas = q('#g-n-capas', hud);
  const nFiltros = q('#g-n-filtros', hud);
  const mini = q('.dock-base-miniatura', base);
  const texto = q('.dock-base-texto', base);

  return {
    botonCapas: q<HTMLButtonElement>('#g-btn-capas', hud),
    anclajeCapas: q('#g-slot-capas', hud),
    botonHerramientas: q<HTMLButtonElement>('#g-btn-herramientas', hud),
    anclajeHerramientas: q('#g-slot-herramientas', hud),
    anclajeMedicion: q('#g-slot-medicion', hud),
    botonFiltros,
    botonBase: q<HTMLButtonElement>('#g-btn-base', base),
    anclajeBase: base,
    fijarCapasVisibles(n) {
      nCapas.textContent = String(n);
    },
    fijarFiltrosActivos(n) {
      nFiltros.textContent = String(n);
      nFiltros.hidden = n === 0;
    },
    marcarFiltros(abierto) {
      botonFiltros.setAttribute('aria-pressed', String(abierto));
    },
    pintarBase(svg, rotulo) {
      mini.innerHTML = svg;
      texto.textContent = rotulo;
    },
  };
}
