import { esMio } from '@/data/local/propietario';
import { crearGestorFormularios } from '@/domain/formularios';
import { crearGestorCapas, crearGestorProyecto, type GestorProyecto } from '@/domain/capas';
import { pedirPersistencia } from '@/domain/tracks/repositorio';
import { enviarPosicion, seguimientoDisponible, subirTrack } from '@/data/api/seguimientoApi';
import { db } from '@/data/local/db';
import { leerTexto } from '@/data/files/trackFiles';
import { montarEmisorPosicion } from '@/domain/tracks/emisorPosicion';
import { SincronizadorTracks } from '@/domain/tracks/sincronizarTracks';
import { TrackRecorder } from '@/domain/tracks/trackRecorder';
import { mostrarAviso } from '@/ui/shared/aviso';
import { montarBotonUbicacion } from '@/ui/shared/botonUbicacion';
import { montarCabecera } from '@/ui/shared/cabecera';
import { montarDock } from '@/ui/shared/dock';
import { montarMedicion, type HerramientaMedir } from '@/ui/shared/herramientaMedir';
import { crearMapa, Traza } from '@/ui/shared/mapa';
import { montarPanelAjustes } from '@/ui/shared/panelAjustes';
import { montarNavegar, type HerramientaNavegar } from '@/ui/shared/herramientaNavegar';
import { montarPanelHerramientas } from '@/ui/shared/panelHerramientas';
import { crearCapasSeguimiento } from '@/ui/gestor/capasSeguimiento';
import { montarPanelCapas } from '@/ui/shared/panelCapas';
import { crearCapaControlesExtra, crearFilaVentanaControles } from '@/ui/shared/ajusteControles';
import { montarPanelUsuario } from '@/ui/shared/panelUsuario';
import { montarOrtofotoOffline, type OrtofotoOffline } from './ortofotoOffline';
import { crearFilaMapaBase } from '@/ui/shared/selectorBase';
import { montarSincronizacionAuto } from '@/ui/shared/sincronizacion';
import { montarControlesMovil } from './controlesMovil';
import { cargarUmbrales, iniciarAlertas } from '@/data/api/alertasApi';
import { puede } from '@/domain/permisos';
import { montarPanelFichas } from './panelFichas';
import { montarPanelTrack } from './panelTrack';

const { botonUsuario, botonUbicacion, botonTrack } = montarCabecera({ conTrack: true });
const dock = montarDock();
const ajustes = montarPanelAjustes({ boton: dock.botonAjustes });
// Cuántos controles se pintan al abrir (por defecto, la última semana)
ajustes.anadir(crearFilaVentanaControles());
let medicion: HerramientaMedir | null = null; // se crean cuando existe el mapa
let unir: { iniciar(): void; detener(): void } | null = null;
let navegar: HerramientaNavegar | null = null;
let ortofoto: OrtofotoOffline | null = null;
montarPanelHerramientas({
  boton: dock.botonHerramientas,
  alPulsar: {
    medir: () => {
      ortofoto?.detenerSeleccion();
      navegar?.detener();
      medicion?.iniciar();
    },
    control: () => {
      ortofoto?.detenerSeleccion();
      navegar?.detener();
      unir?.iniciar();
    },
    navegar: () => {
      ortofoto?.detenerSeleccion();
      medicion?.detener(); // una sola herramienta a la vez
      unir?.detener();
      navegar?.iniciar();
    },
  },
});
montarPanelUsuario({
  boton: botonUsuario,
  motivoBloqueo: () =>
    grabador.estado !== 'inactivo' ? 'Hay un recorrido en curso. Finalízalo antes de cerrar sesión.' : null,
});

const app = crearMapa(document.getElementById('mapa')!);
if (botonUbicacion) montarBotonUbicacion({ boton: botonUbicacion, app });
const mapa = app.map;
const fichas = crearGestorFormularios();
if (puede('rellenar_formularios')) {
  iniciarAlertas(); // alertas de densidad para gestores (la sección de Fichas solo aparece si hay)
  void cargarUmbrales(); // para pintar en rojo la densidad que las supera
}
montarPanelFichas({ boton: dock.botonControl, botonFichas: dock.botonFichas, mapa, gestor: fichas, suspenderConsulta: (s) => app.suspenderConsulta(s) });
unir = montarControlesMovil({ app, fichas }).herramienta;
let proyectoActual: GestorProyecto | null = null;
medicion = montarMedicion({ app, proyecto: () => proyectoActual });
navegar = montarNavegar({ app });
// Ortofoto sin conexión (solo APK): descargar zonas al móvil. Su botón vive en Ajustes.
ortofoto = montarOrtofotoOffline({
  app,
  ajustes,
  detenerOtras: () => {
    medicion?.detener();
    unir?.detener();
    navegar?.detener();
  },
});
const trazaEnCurso = new Traza(mapa); // coral: el recorrido que se está grabando

let centrado = false;
const grabador = new TrackRecorder({
  punto: (p) => {
    if (!centrado) {
      mapa.setView([p.lat, p.lon], 17);
      centrado = true;
    }
    trazaEnCurso.anadir(p);
  },
  error: (e) => mostrarAviso(`Error GPS (${e.code}): ${e.message}`, 'error'),
  cerradoAuto: () => mostrarAviso('El recorrido se cerró automáticamente a las 23:59 y quedó guardado.'),
});
// Al volver a la app (Android puede retrasar el temporizador en segundo plano) se comprueba si ya toca el cierre automático
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void grabador.comprobarCierre();
});
grabador.suscribir((i) => {
  if (i.estado === 'inactivo') centrado = false;
});

// Seguimiento: los recorridos cerrados suben solos a la nube y, mientras se graba, se envía la posición cada 5 min.
const sincTracks = new SincronizadorTracks({
  pendientes: async () => (await db.tracks.where('status').equals('finalizado').toArray()).filter((t) => t.gpxPath && !t.subidoEn && !t.rechazado && esMio(t)),
  leerGpx: leerTexto,
  subir: subirTrack,
  guardar: async (r) => void (await db.tracks.put(r)),
  ahora: Date.now,
});
if (seguimientoDisponible) {
  montarEmisorPosicion(grabador, enviarPosicion);
  let estadoAnterior = grabador.estado;
  grabador.suscribir((i) => {
    if (estadoAnterior !== 'inactivo' && i.estado === 'inactivo') void sincTracks.sincronizar();
    estadoAnterior = i.estado;
  });
  let ultimaVuelta = 0;
  const lanzar = (forzar: boolean): void => {
    if (!forzar && Date.now() - ultimaVuelta < 30_000) return;
    ultimaVuelta = Date.now();
    void sincTracks.sincronizar();
  };
  window.addEventListener('online', () => lanzar(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') lanzar(false);
  });
}

if (botonTrack) montarPanelTrack({ boton: botonTrack, grabador, trazaEnCurso });

async function arrancar(): Promise<void> {
  // Mapa base y capas (preferencias y capas guardadas en el dispositivo)
  const [gestor, proyecto] = await Promise.all([crearGestorCapas(), crearGestorProyecto()]);
  app.conectar(gestor);
  app.conectarProyecto(proyecto);
  proyectoActual = proyecto;
  // El mapa base (Ortofoto | Mapa) se elige en Ajustes, como en la web
  const filaBase = crearFilaMapaBase(gestor);
  if (filaBase) ajustes.anadir(filaBase);
  montarPanelCapas({ gestor, proyecto, boton: dock.botonCapas, alZoom: (id) => void app.zoomACapa(id), capasExtra: [crearCapaControlesExtra(), ...crearCapasSeguimiento({ app })] });
  montarSincronizacionAuto(proyecto);

  await pedirPersistencia();
  const recuperados = await grabador.recuperarPendientes();
  if (recuperados.length > 0) {
    mostrarAviso(`Se recuperaron ${recuperados.length} recorrido(s) que quedaron abiertos al cerrarse la app.`);
  }
  if (seguimientoDisponible) void sincTracks.sincronizar();
}
void arrancar();
