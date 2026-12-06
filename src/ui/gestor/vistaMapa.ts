import { iconoFiltros } from '@/ui/shared/iconos';
import { crearPanelLateral, type PanelLateral } from './panelLateral';
import { estadoVacio } from './vacio';

/** Panel derecho de la pestaña «Mapa»: filtros para decidir qué datos se ven sobre el mapa (por ahora vacío). */
export function montarPanelFiltros(boton: HTMLButtonElement): PanelLateral {
  const panel = crearPanelLateral({ lado: 'der', titulo: 'Filtros', icono: iconoFiltros(16), boton, abierto: false });
  panel.cuerpo.append(
    estadoVacio({
      icono: iconoFiltros(28),
      titulo: 'Sin datos todavía',
      texto: 'Aquí podrás filtrar los controles que se muestran en el mapa cuando haya datos.',
    }),
  );
  return panel;
}
