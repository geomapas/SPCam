import { crearGestorCapas, crearGestorProyecto, type GestorProyecto } from '@/domain/capas';
import { montarMedicion, type HerramientaMedir } from '@/ui/shared/herramientaMedir';
import { montarZoomCaja } from '@/ui/shared/herramientaZoomCaja';
import { crearMapa } from '@/ui/shared/mapa';
import { montarPanelAjustes } from '@/ui/shared/panelAjustes';
import { montarPanelCapas } from '@/ui/shared/panelCapas';
import { crearCapaControlesExtra, crearFilaVentanaControles } from '@/ui/shared/ajusteControles';
import { crearCapasSeguimiento } from './capasSeguimiento';
import { montarPanelUsuario } from '@/ui/shared/panelUsuario';
import { crearFilaMapaBase } from '@/ui/shared/selectorBase';
import { montarSincronizacionAuto } from '@/ui/shared/sincronizacion';
import { montarEscritorio } from './escritorio';
import { pedirDestinoMedicion } from './guardarMedicion';
import { montarEdicionFicha } from './edicionFicha';
import { montarRegistrosMapa } from './registrosMapa';
import { cargarUmbrales, iniciarAlertas } from '@/data/api/alertasApi';
import { montarControlesWeb } from './controlesWeb';

// Estructura de escritorio: barra con pestañas, herramientas, Capas | Filtros, ajustes y usuario, y paneles laterales
const escritorio = montarEscritorio();
montarPanelUsuario({ boton: escritorio.botonUsuario });
const ajustes = montarPanelAjustes({ boton: escritorio.botonAjustes, centrado: true });
// Cuántos controles se pintan al abrir (por defecto, la última semana)
ajustes.anadir(crearFilaVentanaControles());

let medicion: HerramientaMedir | null = null; // se crea cuando existe el mapa
// Herramienta «Medir» de la barra: alterna la medición
escritorio.herramientas.botonMedir.addEventListener('click', () => {
  if (medicion?.activa) return medicion.detener();
  controles.herramienta.detener(); // una herramienta de dibujo a la vez
  medicion?.iniciar();
});

const app = crearMapa(document.getElementById('mapa')!);
// Recorridos y posición de técnicos: tienen su propio panel («Técnicos») en vez de ir entre las capas
const seguimiento = crearCapasSeguimiento({ app });
if (seguimiento.length === 0) {
  escritorio.paneles.botonTecnicos.hidden = true;
  escritorio.panelTecnicos.cerrar();
} else {
  const lista = document.createElement('div');
  lista.className = 'lista-div';
  for (const capa of seguimiento) lista.append(capa.fila);
  escritorio.panelTecnicos.cuerpo.append(lista);
}
// Registros de la nube: chinchetas en el mapa y, en el panel de Filtros, la lista y la ficha de cada uno
const registrosMapa = montarRegistrosMapa({ app, panel: escritorio.panelFiltros,
    detalle: escritorio.panelDetalle, fijarFiltrosActivos: (n) => escritorio.paneles.fijarFiltrosActivos(n) });
iniciarAlertas();
void cargarUmbrales();
// «Abrir en el mapa» desde la pestaña Datos
window.addEventListener('spcam:ver-en-datos', () => escritorio.mostrar('datos'));
window.addEventListener('spcam:abrir-registro', (ev) => {
  escritorio.mostrar('mapa');
  registrosMapa.abrirRegistro((ev as CustomEvent<string>).detail);
});
// «Ver en el mapa» un control desde la pestaña Datos
window.addEventListener('spcam:ver-control', (ev) => {
  escritorio.mostrar('mapa');
  controles.irA((ev as CustomEvent<string>).detail);
});
// Editar una ficha: se muestra en el mapa (con sus áreas) y se abre el editor encima
const edicion = montarEdicionFicha(app);
window.addEventListener('spcam:editar-registro', (ev) => {
  const id = (ev as CustomEvent<string>).detail;
  escritorio.mostrar('mapa');
  registrosMapa.abrirRegistro(id);
  void edicion.editar(id);
});
let proyectoActual: GestorProyecto | null = null;
// El botón «Medir» de la barra refleja si se está midiendo (también al terminar con Escape, Guardar o al cambiar de pestaña)
// En el escritorio, el valor medido va dentro de la barra y «Guardar» pregunta si va a una capa nueva o a una existente
medicion = montarMedicion({
  app,
  proyecto: () => proyectoActual,
  valorEnBarra: true,
  alGuardar: pedirDestinoMedicion,
  alCambiar: (activa) => escritorio.herramientas.marcarMedir(activa),
});
// Herramienta «Control»: unir puntos en un polígono de control (dibuja el contorno; los puntos de dentro quedan unidos)
const controles = montarControlesWeb({
  app,
  registros: () => registrosMapa.visibles(),
  soloPuntos: () => registrosMapa.soloPuntos(),
  opciones: () => registrosMapa.opciones(),
  alCambiar: (activa) => escritorio.herramientas.marcarControl(activa),
});
escritorio.herramientas.botonControl.addEventListener('click', () => {
  if (controles.herramienta.activa) controles.herramienta.detener();
  else {
    medicion?.detener(); // una herramienta de dibujo a la vez
    controles.herramienta.iniciar();
  }
});
// Herramienta «Zoom a caja» (un solo uso): se puede usar en mitad de una medición sin perder los puntos
const zoomCaja = montarZoomCaja({ mapa: app.map, alCambiar: (activa) => escritorio.herramientas.marcarZoomCaja(activa) });
escritorio.herramientas.botonZoomCaja.addEventListener('click', () => (zoomCaja.activa ? zoomCaja.detener() : zoomCaja.iniciar()));
escritorio.alSalirDelMapa(() => {
  medicion?.detener();
  controles.herramienta.detener();
  zoomCaja.detener();
});

// El mapa cambia de tamaño al cambiar de pestaña o al abrir/cerrar los paneles laterales: hay que avisar a Leaflet
new ResizeObserver(() => app.map.invalidateSize()).observe(document.getElementById('mapa')!);

void Promise.all([crearGestorCapas(), crearGestorProyecto()]).then(([gestor, proyecto]) => {
  app.conectar(gestor);
  app.conectarProyecto(proyecto);
  proyectoActual = proyecto;
  // El mapa base (Ortofoto | Mapa) se elige en Ajustes
  const filaBase = crearFilaMapaBase(gestor);
  if (filaBase) ajustes.anadir(filaBase);
  // El panel de capas es el panel lateral izquierdo: se abre con el botón «Capas» de la barra y el mapa se estrecha
  montarPanelCapas({
    gestor,
    proyecto,
    boton: escritorio.paneles.botonCapas,
    superficie: escritorio.panelCapas,
    cerrarAlElegir: false,
    alZoom: (id) => void app.zoomACapa(id),
    // «Controles / Prospecciones»: junto a las capas temáticas (Recintos SIGPAC…)
    capasExtra: [crearCapaControlesExtra()],
  });
  // Número de capas visibles en el botón
  const contar = (): void =>
    escritorio.paneles.fijarCapasVisibles(gestor.estado.activas.length + proyecto.capasEnPanel.filter((c) => c.visible).length);
  montarSincronizacionAuto(proyecto);
  gestor.suscribir(contar);
  proyecto.suscribir(contar);
  contar();
});
