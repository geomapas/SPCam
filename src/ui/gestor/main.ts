import '@/ui/shared/tema';
import { crearGestorCapas, crearGestorProyecto, type GestorProyecto } from '@/domain/capas';
import { montarDock } from '@/ui/shared/dock';
import { montarMedicion, type HerramientaMedir } from '@/ui/shared/herramientaMedir';
import { crearMapa } from '@/ui/shared/mapa';
import { montarPanelAjustes } from '@/ui/shared/panelAjustes';
import { montarPanelCapas } from '@/ui/shared/panelCapas';
import { montarPanelHerramientas } from '@/ui/shared/panelHerramientas';
import { montarPanelUsuario } from '@/ui/shared/panelUsuario';
import { montarSelectorBase } from '@/ui/shared/selectorBase';
import { montarEscritorio } from './escritorio';

// Estructura de escritorio: barra con pestañas (Mapa · Base de datos · Gestión) y panel de filtros
const escritorio = montarEscritorio();
montarPanelUsuario({ boton: escritorio.botonUsuario });

// Pestaña «Mapa»: el mismo mapa y la misma interfaz flotante que en el móvil
const dock = montarDock();
montarPanelAjustes({ boton: dock.botonAjustes });
let medicion: HerramientaMedir | null = null; // se crea cuando existe el mapa
montarPanelHerramientas({ boton: dock.botonHerramientas, alPulsar: { medir: () => medicion?.iniciar() } });

const app = crearMapa(document.getElementById('mapa')!);
let proyectoActual: GestorProyecto | null = null;
medicion = montarMedicion({ app, proyecto: () => proyectoActual });
escritorio.alSalirDelMapa(() => medicion?.detener());

// El mapa cambia de tamaño al cambiar de pestaña (con o sin panel de filtros): hay que avisar a Leaflet
new ResizeObserver(() => app.map.invalidateSize()).observe(document.getElementById('mapa')!);

void Promise.all([crearGestorCapas(), crearGestorProyecto()]).then(([gestor, proyecto]) => {
  app.conectar(gestor);
  app.conectarProyecto(proyecto);
  proyectoActual = proyecto;
  montarSelectorBase({ gestor, boton: dock.botonBase, pintarBoton: dock.pintarBase });
  montarPanelCapas({ gestor, proyecto, boton: dock.botonCapas, alZoom: (id) => void app.zoomACapa(id) });
});
