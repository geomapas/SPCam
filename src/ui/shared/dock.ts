import { puede } from '@/domain/permisos';
import { hayHerramientas } from './panelHerramientas';
import { iconoAjustes, iconoCapas, iconoFicha, iconoLlave, iconoMasNegrita } from './iconos';

export interface Dock {
  /** Abre la hoja de capas */
  botonCapas: HTMLButtonElement;
  /** «+ Control»: despliega la opción de crear un control nuevo */
  botonControl: HTMLButtonElement;
  /** Abre la hoja con las fichas guardadas (borradores y completas) */
  botonFichas: HTMLButtonElement;
  /** Abre las herramientas (medir, consulta, ir a coordenadas) */
  botonHerramientas: HTMLButtonElement;
  /** Abre los ajustes (apariencia) */
  botonAjustes: HTMLButtonElement;
}

/** Dock inferior flotante: capas, herramientas, + Control, fichas y ajustes. Los botones se conectan a sus paneles desde fuera. */
export function montarDock(): Dock {
  const nav = document.createElement('nav');
  nav.className = 'dock';
  nav.innerHTML = `
    <div class="dock-barra vidrio">
      <button class="dock-boton" id="dk-capas" type="button" aria-label="Capas" title="Capas">${iconoCapas(26)}</button>
      <button class="dock-boton" id="dk-herramientas" type="button" aria-label="Herramientas" title="Herramientas">${iconoLlave(26)}</button>
      <button class="dock-control" id="dk-control" type="button" aria-label="Nuevo control">${iconoMasNegrita(14)}<span>Control</span></button>
      <button class="dock-boton" id="dk-fichas" type="button" aria-label="Fichas guardadas" title="Fichas">${iconoFicha(26)}</button>
      <button class="dock-boton" id="dk-ajustes" type="button" aria-label="Ajustes" title="Ajustes">${iconoAjustes(26)}</button>
    </div>`;
  document.body.append(nav);
  const botonControl = nav.querySelector<HTMLButtonElement>('#dk-control')!;
  const botonHerramientas = nav.querySelector<HTMLButtonElement>('#dk-herramientas')!;
  const botonFichas = nav.querySelector<HTMLButtonElement>('#dk-fichas')!;
  botonControl.hidden = !puede('crear_controles');
  botonHerramientas.hidden = !hayHerramientas();
  botonFichas.hidden = !puede('rellenar_formularios');
  return {
    botonCapas: nav.querySelector<HTMLButtonElement>('#dk-capas')!,
    botonControl,
    botonFichas,
    botonHerramientas,
    botonAjustes: nav.querySelector<HTMLButtonElement>('#dk-ajustes')!,
  };
}
