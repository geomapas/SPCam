import L from 'leaflet';

export interface HerramientaZoomCaja {
  /** Activa la herramienta: el siguiente rectángulo que se arrastre sobre el mapa se encuadra y la herramienta se apaga sola. */
  iniciar(): void;
  /** Cancela la herramienta (también con Escape). */
  detener(): void;
  /** Si está esperando que se dibuje la caja. */
  readonly activa: boolean;
}

/** Por debajo de este tamaño (px) un arrastre se considera un simple toque y no hace zoom. */
const MINIMO_PX = 12;

/**
 * Herramienta «Zoom a caja»: de un solo uso. Se activa, se arrastra un rectángulo sobre el mapa y se encuadra esa zona;
 * después se apaga sola. Escape la cancela. Funciona con ratón y con el dedo.
 *
 * Es compatible con la medición: mientras está activa, el arrastre y los toques NO llegan al mapa (no se añaden vértices
 * ni se mueve el mapa), y al terminar la medición sigue con sus puntos.
 */
export function montarZoomCaja(opts: {
  mapa: L.Map;
  /** Se llama al activarse y al apagarse (por cualquier causa), p. ej. para marcar el botón de la barra. */
  alCambiar?: (activa: boolean) => void;
  /** Si se indica, al soltar la caja se llama a esto con el recuadro (en vez de encuadrar el mapa en él). Sirve para reutilizar el gesto, p. ej. al elegir una zona. */
  alCaja?: (limites: L.LatLngBounds) => void;
}): HerramientaZoomCaja {
  const { mapa } = opts;
  const contenedor = mapa.getContainer();
  let activa = false;
  let arrastreEnCurso = false;
  let inicio: L.Point | null = null;
  let idPuntero: number | null = null;
  let caja: HTMLDivElement | null = null;
  let arrastrePermitido = false;

  const punto = (ev: PointerEvent): L.Point => {
    const r = contenedor.getBoundingClientRect();
    return L.point(ev.clientX - r.left, ev.clientY - r.top);
  };

  const pintarCaja = (a: L.Point, b: L.Point): void => {
    if (!caja) return;
    caja.style.left = `${Math.min(a.x, b.x)}px`;
    caja.style.top = `${Math.min(a.y, b.y)}px`;
    caja.style.width = `${Math.abs(a.x - b.x)}px`;
    caja.style.height = `${Math.abs(a.y - b.y)}px`;
  };

  const quitarCaja = (): void => {
    caja?.remove();
    caja = null;
  };

  /** El toque que sigue a soltar el ratón no debe llegar a la medición como un punto nuevo. */
  const tragarSiguienteClic = (): void => {
    const parar = (e: Event): void => e.stopPropagation();
    contenedor.addEventListener('click', parar, { capture: true, once: true });
    setTimeout(() => contenedor.removeEventListener('click', parar, { capture: true }), 80);
  };

  const alBajar = (ev: PointerEvent): void => {
    if (!activa || arrastreEnCurso) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    arrastreEnCurso = true;
    idPuntero = ev.pointerId;
    inicio = punto(ev);
    contenedor.setPointerCapture(ev.pointerId);
    caja = document.createElement('div');
    caja.className = 'zoomcaja-rect';
    contenedor.append(caja);
    pintarCaja(inicio, inicio);
  };

  const alMover = (ev: PointerEvent): void => {
    if (!activa || !arrastreEnCurso || ev.pointerId !== idPuntero || !inicio) return;
    ev.preventDefault();
    ev.stopPropagation();
    pintarCaja(inicio, punto(ev));
  };

  const alSoltar = (ev: PointerEvent): void => {
    if (!activa || !arrastreEnCurso || ev.pointerId !== idPuntero || !inicio) return;
    ev.preventDefault();
    ev.stopPropagation();
    const fin = punto(ev);
    const a = inicio;
    arrastreEnCurso = false;
    inicio = null;
    idPuntero = null;
    quitarCaja();
    tragarSiguienteClic();
    if (Math.abs(fin.x - a.x) < MINIMO_PX || Math.abs(fin.y - a.y) < MINIMO_PX) return; // fue un toque: se sigue esperando la caja
    const limites = L.latLngBounds(mapa.containerPointToLatLng(a), mapa.containerPointToLatLng(fin));
    detener();
    if (opts.alCaja) opts.alCaja(limites);
    else mapa.fitBounds(limites, { animate: true, maxZoom: 21 });
  };

  const alCancelarPuntero = (ev: PointerEvent): void => {
    if (!arrastreEnCurso || ev.pointerId !== idPuntero) return;
    arrastreEnCurso = false;
    inicio = null;
    idPuntero = null;
    quitarCaja();
  };

  /** Escape cancela solo esta herramienta (no la medición que pueda estar en curso). */
  const alTeclado = (ev: KeyboardEvent): void => {
    if (!activa || ev.key !== 'Escape') return;
    if (document.querySelector('.modal-fondo')) return;
    ev.stopImmediatePropagation();
    detener();
  };

  function detener(): void {
    if (!activa) return;
    activa = false;
    arrastreEnCurso = false;
    inicio = null;
    idPuntero = null;
    quitarCaja();
    contenedor.removeEventListener('pointerdown', alBajar, true);
    contenedor.removeEventListener('pointermove', alMover, true);
    contenedor.removeEventListener('pointerup', alSoltar, true);
    contenedor.removeEventListener('pointercancel', alCancelarPuntero, true);
    document.removeEventListener('keydown', alTeclado, true);
    contenedor.classList.remove('zoomcaja-mapa');
    if (arrastrePermitido) mapa.dragging.enable();
    opts.alCambiar?.(false);
  }

  function iniciar(): void {
    if (activa) return;
    activa = true;
    mapa.closePopup();
    arrastrePermitido = mapa.dragging.enabled();
    mapa.dragging.disable(); // en pantallas táctiles el dedo no debe mover el mapa mientras se dibuja la caja
    contenedor.classList.add('zoomcaja-mapa');
    contenedor.addEventListener('pointerdown', alBajar, true);
    contenedor.addEventListener('pointermove', alMover, true);
    contenedor.addEventListener('pointerup', alSoltar, true);
    contenedor.addEventListener('pointercancel', alCancelarPuntero, true);
    document.addEventListener('keydown', alTeclado, true);
    opts.alCambiar?.(true);
  }

  return {
    iniciar,
    detener,
    get activa() {
      return activa;
    },
  };
}
