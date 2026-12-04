import { crearGestorCapas, crearGestorProyecto, type GestorProyecto } from '@/domain/capas';
import { montarMedicion, type HerramientaMedir } from '@/ui/shared/herramientaMedir';
import { crearMapa } from '@/ui/shared/mapa';
import { montarPanelAjustes } from '@/ui/shared/panelAjustes';
import { montarPanelCapas } from '@/ui/shared/panelCapas';
import { montarPanelUsuario } from '@/ui/shared/panelUsuario';
import { montarSelectorBase } from '@/ui/shared/selectorBase';
import { montarSincronizacionAuto } from '@/ui/shared/sincronizacion';
import { crearDesplegable } from '@/ui/shared/superficies';
import { montarEscritorio } from './escritorio';
import { montarHerramientasMapa } from './herramientasMapa';
import { montarHudMapa } from './hudMapa';

// Estructura de escritorio: barra con pestañas (Mapa · Base de datos · Gestión), ajustes, usuario y panel de filtros
const escritorio = montarEscritorio();
montarPanelUsuario({ boton: escritorio.botonUsuario });
montarPanelAjustes({ boton: escritorio.botonAjustes, anclado: { anclaje: escritorio.anclajeAjustes } });

// Pestaña «Mapa»: botones Capas · Herramientas · Filtros arriba a la izquierda, mapa base abajo a la derecha
const hud = montarHudMapa({ alFiltros: () => escritorio.filtros.alternar() });
escritorio.filtros.alCambiar((abierto) => hud.marcarFiltros(abierto));

let medicion: HerramientaMedir | null = null; // se crea cuando existe el mapa
// Panel de herramientas: se despliega bajo los botones (no modal) y, de momento, solo ofrece «Medir» (alterna)
const herramientas = montarHerramientasMapa({
  boton: hud.botonHerramientas,
  anclaje: hud.anclajeHerramientas,
  alMedir: () => (medicion?.activa ? medicion.detener() : medicion?.iniciar()),
});

const app = crearMapa(document.getElementById('mapa')!);
let proyectoActual: GestorProyecto | null = null;
// La barra de medición cuelga del HUD (bajo Herramientas); el botón «Medir» refleja si se está midiendo
medicion = montarMedicion({
  app,
  proyecto: () => proyectoActual,
  anclajeBarra: hud.anclajeMedicion,
  alCambiar: (activa) => herramientas.marcarMedir(activa),
});
escritorio.alSalirDelMapa(() => medicion?.detener());

// El mapa cambia de tamaño al cambiar de pestaña o al abrir/cerrar los filtros: hay que avisar a Leaflet
new ResizeObserver(() => app.map.invalidateSize()).observe(document.getElementById('mapa')!);

void Promise.all([crearGestorCapas(), crearGestorProyecto()]).then(([gestor, proyecto]) => {
  app.conectar(gestor);
  app.conectarProyecto(proyecto);
  proyectoActual = proyecto;
  montarSelectorBase({
    gestor,
    boton: hud.botonBase,
    pintarBoton: hud.pintarBase,
    anclado: { anclaje: hud.anclajeBase, arriba: true },
  });
  // El panel de capas cuelga del botón y no es modal: se puede seguir usando el mapa con él abierto
  montarPanelCapas({
    gestor,
    proyecto,
    boton: hud.botonCapas,
    superficie: crearDesplegable({ boton: hud.botonCapas, anclaje: hud.anclajeCapas, titulo: 'Capas', cabecera: false }),
    cerrarAlElegir: false,
    alZoom: (id) => void app.zoomACapa(id),
  });
  // Número de capas visibles en el botón
  const contar = (): void =>
    hud.fijarCapasVisibles(gestor.estado.activas.length + proyecto.capasEnPanel.filter((c) => c.visible).length);
  montarSincronizacionAuto(proyecto);
  gestor.suscribir(contar);
  proyecto.suscribir(contar);
  contar();
});
