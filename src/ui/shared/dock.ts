import { puede } from '@/domain/permisos';
import { iconoAjustes, iconoCapas, iconoLlave, iconoMasNegrita } from './iconos';

export interface Dock {
  /** Miniatura del mapa base actual: abre el selector */
  botonBase: HTMLButtonElement;
  /** Abre la hoja de capas */
  botonCapas: HTMLButtonElement;
  /** «+ Control»: nueva ficha de muestreo */
  botonControl: HTMLButtonElement;
  /** Abre las herramientas (medir, consulta, ir a coordenadas) */
  botonHerramientas: HTMLButtonElement;
  /** Abre los ajustes (apariencia) */
  botonAjustes: HTMLButtonElement;
  /** Pone la miniatura y el rótulo del mapa base elegido */
  pintarBase(svg: string, rotulo: string): void;
}

/** Dock inferior flotante: mapa base, capas, + Control, herramientas y ajustes. Los botones se conectan a sus paneles desde fuera. */
export function montarDock(): Dock {
  const nav = document.createElement('nav');
  nav.className = 'dock';
  nav.innerHTML = `
    <div class="dock-barra vidrio">
      <button class="dock-base" id="dk-base" type="button" aria-label="Cambiar mapa base">
        <span class="dock-base-miniatura"></span><span class="dock-base-texto"></span>
      </button>
      <button class="dock-boton" id="dk-capas" type="button" aria-label="Capas" title="Capas">${iconoCapas(26)}</button>
      <button class="dock-control" id="dk-control" type="button" aria-label="Nuevo control">${iconoMasNegrita(14)}<span>Control</span></button>
      <button class="dock-boton" id="dk-herramientas" type="button" aria-label="Herramientas" title="Herramientas">${iconoLlave(26)}</button>
      <button class="dock-boton" id="dk-ajustes" type="button" aria-label="Ajustes" title="Ajustes">${iconoAjustes(26)}</button>
    </div>`;
  document.body.append(nav);
  const botonBase = nav.querySelector<HTMLButtonElement>('#dk-base')!;
  const mini = nav.querySelector<HTMLElement>('.dock-base-miniatura')!;
  const texto = nav.querySelector<HTMLElement>('.dock-base-texto')!;
  const botonControl = nav.querySelector<HTMLButtonElement>('#dk-control')!;
  const botonHerramientas = nav.querySelector<HTMLButtonElement>('#dk-herramientas')!;
  botonControl.hidden = !puede('crear_controles');
  botonHerramientas.hidden = !puede('usar_herramientas');
  return {
    botonBase,
    botonCapas: nav.querySelector<HTMLButtonElement>('#dk-capas')!,
    botonControl,
    botonHerramientas,
    botonAjustes: nav.querySelector<HTMLButtonElement>('#dk-ajustes')!,
    pintarBase(svg, rotulo) {
      mini.innerHTML = svg;
      texto.textContent = rotulo;
    },
  };
}
