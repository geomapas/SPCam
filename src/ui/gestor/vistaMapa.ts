import { iconoFiltros } from '@/ui/shared/iconos';
import { estadoVacio } from './vacio';

export interface VistaMapa {
  /** Panel de la derecha. Solo se ve en la pestaña del mapa. */
  panel: HTMLElement;
  /** Zona donde irán los filtros. */
  cuerpo: HTMLElement;
}

/** Panel derecho de la pestaña «Mapa»: filtros para decidir qué datos se ven sobre el mapa (por ahora vacío). */
export function montarVistaMapa(): VistaMapa {
  const panel = document.createElement('aside');
  panel.className = 'g-panel';
  panel.setAttribute('aria-label', 'Filtros del mapa');
  panel.innerHTML = `
    <div class="g-panel-cab">
      <span class="g-panel-titulo">${iconoFiltros(16)}<span>Filtros</span></span>
    </div>
    <div class="g-panel-cuerpo"></div>
    <div class="g-panel-pie"><span class="nota">Controles en el mapa</span><span class="dato-mono" id="g-contador">0</span></div>`;
  const cuerpo = panel.querySelector<HTMLElement>('.g-panel-cuerpo')!;
  cuerpo.append(
    estadoVacio({
      icono: iconoFiltros(28),
      titulo: 'Sin datos todavía',
      texto: 'Aquí podrás filtrar los controles que se muestran en el mapa cuando haya datos.',
    }),
  );
  document.body.append(panel);
  return { panel, cuerpo };
}
