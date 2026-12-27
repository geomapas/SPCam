import { iconoCerrar } from './iconos';

/** Algo que se abre y se cierra encima del mapa: un popover o una hoja inferior. */
export interface Superficie {
  readonly abierta: boolean;
  abrir(): void;
  cerrar(): void;
  alternar(): void;
}

const todas = new Set<Superficie>();
const cerrarOtras = (yo: Superficie) => todas.forEach((s) => s !== yo && s.cerrar());

/** Teclado: Escape cierra lo que esté abierto. Se registra una sola vez. */
let escapeRegistrado = false;
function registrarEscape(): void {
  if (escapeRegistrado) return;
  escapeRegistrado = true;
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') todas.forEach((s) => s.cerrar());
  });
}

/** Dónde se dibuja un popover: pegado a un elemento concreto (escritorio) en vez de a la cabecera o al dock. */
export interface Anclaje {
  /** Elemento con position: relative que contiene el botón; el popover se abre pegado a él. */
  anclaje: HTMLElement;
  /** Abre hacia arriba en vez de hacia abajo (botones situados abajo). */
  arriba?: boolean;
}

/**
 * Popover: menú flotante anclado a la cabecera (zona «cabecera»), al dock inferior (zona «dock»)
 * o a un elemento concreto (zona «anclado», para el escritorio).
 * Solo hay una superficie abierta a la vez. Se cierra al tocar fuera, con Escape o al pulsar de nuevo el botón.
 */
export function crearPopover(opts: {
  boton: HTMLElement;
  zona: 'cabecera' | 'dock' | 'anclado';
  alinear?: 'inicio' | 'fin' | 'centro';
  etiqueta: string;
  contenido: HTMLElement;
  /** Clase extra para fijar el ancho de la tarjeta */
  ancho?: string;
  /** Obligatorio con zona «anclado» */
  anclado?: Anclaje;
  alAbrir?: () => void;
}): Superficie & { tarjeta: HTMLElement } {
  const { boton, zona, alinear = 'fin', etiqueta, contenido, ancho, anclado, alAbrir } = opts;
  const raiz = document.createElement('div');
  raiz.className = `popover popover-${zona}${zona === 'anclado' && anclado?.arriba ? ' popover-arriba' : ''}`;
  raiz.dataset.alinear = alinear;
  raiz.hidden = true;
  const fila = document.createElement('div');
  fila.className = 'popover-fila';
  const tarjeta = document.createElement('div');
  tarjeta.className = `tarjeta-popover vidrio${ancho ? ' ' + ancho : ''}`;
  tarjeta.setAttribute('role', 'dialog');
  tarjeta.setAttribute('aria-label', etiqueta);
  tarjeta.append(contenido);
  fila.append(tarjeta);
  raiz.append(fila);
  (zona === 'anclado' && anclado ? anclado.anclaje : document.body).append(raiz);
  boton.setAttribute('aria-haspopup', 'dialog');
  boton.setAttribute('aria-expanded', 'false');

  const api: Superficie & { tarjeta: HTMLElement } = {
    tarjeta,
    get abierta() {
      return !raiz.hidden;
    },
    abrir() {
      cerrarOtras(api);
      raiz.hidden = false;
      boton.setAttribute('aria-expanded', 'true');
      alAbrir?.();
    },
    cerrar() {
      raiz.hidden = true;
      boton.setAttribute('aria-expanded', 'false');
    },
    alternar() {
      if (raiz.hidden) api.abrir();
      else api.cerrar();
    },
  };
  boton.addEventListener('click', () => api.alternar());
  document.addEventListener('click', (ev) => {
    if (raiz.hidden) return;
    // composedPath() se calcula al lanzar el clic: sigue valiendo aunque el botón pulsado ya se haya sustituido al repintar el panel
    const ruta = ev.composedPath();
    if (ruta.includes(tarjeta) || ruta.includes(boton)) return;
    api.cerrar();
  });
  todas.add(api);
  registrarEscape();
  return api;
}

/**
 * Desplegable fijo: panel que se abre justo debajo de su botón y NO es modal. Se puede seguir usando el resto de la
 * interfaz con él abierto; solo se cierra con su botón, con su X (si lleva cabecera) o desde el código. No cierra ni lo cierra otra superficie.
 */
export function crearDesplegable(opts: {
  boton: HTMLElement;
  /** Elemento con position: relative que contiene el botón; el panel cuelga de él. */
  anclaje: HTMLElement;
  titulo: string;
  /** Cabecera con el título y la X. Por defecto sí; sin ella el panel se cierra solo con su botón (el título queda como etiqueta de accesibilidad). */
  cabecera?: boolean;
  alAbrir?: () => void;
}): Superficie & { cuerpo: HTMLElement } {
  const { boton, anclaje, titulo, cabecera = true, alAbrir } = opts;
  const raiz = document.createElement('section');
  raiz.className = 'desplegable';
  raiz.hidden = true;
  raiz.setAttribute('role', 'region');
  raiz.setAttribute('aria-label', titulo);
  const cuerpo = document.createElement('div');
  cuerpo.className = 'desplegable-cuerpo';
  let cerrarBtn: HTMLButtonElement | null = null;
  if (cabecera) {
    const cab = document.createElement('div');
    cab.className = 'desplegable-cab';
    const h = document.createElement('h2');
    h.className = 'etiqueta-sec';
    h.textContent = titulo;
    cerrarBtn = document.createElement('button');
    cerrarBtn.type = 'button';
    cerrarBtn.className = 'btn-cerrar';
    cerrarBtn.setAttribute('aria-label', 'Cerrar');
    cerrarBtn.innerHTML = iconoCerrar(14);
    cab.append(h, cerrarBtn);
    raiz.append(cab);
  }
  raiz.append(cuerpo);
  anclaje.append(raiz);
  boton.setAttribute('aria-expanded', 'false');

  const api: Superficie & { cuerpo: HTMLElement } = {
    cuerpo,
    get abierta() {
      return !raiz.hidden;
    },
    abrir() {
      raiz.hidden = false;
      boton.setAttribute('aria-expanded', 'true');
      alAbrir?.();
    },
    cerrar() {
      raiz.hidden = true;
      boton.setAttribute('aria-expanded', 'false');
    },
    alternar() {
      if (raiz.hidden) api.abrir();
      else api.cerrar();
    },
  };
  boton.addEventListener('click', () => api.alternar());
  cerrarBtn?.addEventListener('click', () => api.cerrar());
  return api;
}

/**
 * Hoja inferior (bottom sheet): sube desde abajo con un tirador; se cierra arrastrándola hacia abajo,
 * tocando el fondo oscuro, con la X o con Escape.
 */
export function crearHoja(opts: {
  boton: HTMLElement;
  titulo: string;
  alAbrir?: () => void;
  /** Se llama al cerrarse, sea cual sea el motivo (X, arrastre, fondo, Escape u otra superficie que se abre). */
  alCerrar?: () => void;
}): Superficie & { cuerpo: HTMLElement } {
  const { boton, titulo, alAbrir, alCerrar } = opts;
  const fondo = document.createElement('div');
  fondo.className = 'hoja-fondo';
  const raiz = document.createElement('section');
  raiz.className = 'hoja';
  raiz.setAttribute('role', 'dialog');
  raiz.setAttribute('aria-label', titulo);
  const panel = document.createElement('div');
  panel.className = 'hoja-panel';

  const asa = document.createElement('div');
  asa.className = 'hoja-asa';
  const barra = document.createElement('div');
  barra.className = 'hoja-barra';
  const cab = document.createElement('div');
  cab.className = 'hoja-cab';
  const h = document.createElement('h2');
  h.className = 'hoja-titulo';
  h.textContent = titulo;
  const cerrarBtn = document.createElement('button');
  cerrarBtn.type = 'button';
  cerrarBtn.className = 'btn-cerrar';
  cerrarBtn.setAttribute('aria-label', 'Cerrar');
  cerrarBtn.innerHTML = iconoCerrar(14);
  cab.append(h, cerrarBtn);
  asa.append(barra, cab);

  const cuerpo = document.createElement('div');
  cuerpo.className = 'hoja-cuerpo';
  panel.append(asa, cuerpo);
  raiz.append(panel);
  document.body.append(fondo, raiz);
  boton.setAttribute('aria-haspopup', 'dialog');
  boton.setAttribute('aria-expanded', 'false');

  let abierta = false;
  const api: Superficie & { cuerpo: HTMLElement } = {
    cuerpo,
    get abierta() {
      return abierta;
    },
    abrir() {
      cerrarOtras(api);
      abierta = true;
      fondo.classList.add('abierta');
      raiz.classList.add('abierta');
      boton.setAttribute('aria-expanded', 'true');
      alAbrir?.();
    },
    cerrar() {
      const estabaAbierta = abierta;
      abierta = false;
      fondo.classList.remove('abierta');
      raiz.classList.remove('abierta');
      panel.style.transform = '';
      boton.setAttribute('aria-expanded', 'false');
      if (estabaAbierta) alCerrar?.();
    },
    alternar() {
      if (abierta) api.cerrar();
      else api.abrir();
    },
  };
  boton.addEventListener('click', () => api.alternar());
  cerrarBtn.addEventListener('click', () => api.cerrar());
  fondo.addEventListener('click', () => api.cerrar());

  // Arrastrar el tirador hacia abajo para cerrar
  let y0: number | null = null;
  asa.addEventListener('pointerdown', (ev) => {
    if ((ev.target as HTMLElement).closest('button')) return;
    y0 = ev.clientY;
    panel.style.transition = 'none';
    asa.setPointerCapture?.(ev.pointerId);
  });
  asa.addEventListener('pointermove', (ev) => {
    if (y0 === null) return;
    panel.style.transform = `translateY(${Math.max(0, ev.clientY - y0)}px)`;
  });
  const soltar = (ev: PointerEvent) => {
    if (y0 === null) return;
    const dy = ev.clientY - y0;
    y0 = null;
    panel.style.transition = '';
    if (dy > 90) api.cerrar();
    else panel.style.transform = '';
  };
  asa.addEventListener('pointerup', soltar);
  asa.addEventListener('pointercancel', soltar);

  todas.add(api);
  registrarEscape();
  return api;
}

/**
 * Hoja deslizable NO modal: se apoya sobre el dock (que sigue a la vista), sin fondo oscuro, y deja tocar el mapa.
 * Se abre a media pantalla; arrastrando el tirador hacia arriba pasa a casi toda la pantalla, hacia abajo vuelve a media y,
 * si se baja más, se cierra. Cabecera: título, hueco para acciones (filtro…) y botón de cerrar.
 */
export function crearPanelDeslizable(opts: {
  boton: HTMLElement;
  titulo: string;
  alAbrir?: () => void;
  alCerrar?: () => void;
  /**
   * Gestos en todo el cuerpo (no solo en el tirador): en media altura, deslizar hacia arriba lo despliega; desplegado, deslizar hacia
   * abajo desde arriba del todo lo vuelve a media altura (sin cerrarlo). Cerrar del todo sigue siendo cosa del tirador, la X o Escape.
   */
  gestosCuerpo?: boolean;
  /** Clase extra para la raíz (estilos propios del contenido). */
  claseRaiz?: string;
}): Superficie & { cuerpo: HTMLElement; acciones: HTMLElement; plegar(): void; abrirGrande(): void; alturaOcupada(): number } {
  const { boton, titulo, alAbrir, alCerrar } = opts;
  const raiz = document.createElement('section');
  raiz.className = `desliz${opts.gestosCuerpo ? ' desliz-gestos' : ''}${opts.claseRaiz ? ` ${opts.claseRaiz}` : ''}`;
  raiz.hidden = true;
  raiz.setAttribute('role', 'region');
  raiz.setAttribute('aria-label', titulo);
  const panel = document.createElement('div');
  panel.className = 'desliz-panel';
  const asa = document.createElement('div');
  asa.className = 'desliz-asa';
  const barra = document.createElement('div');
  barra.className = 'hoja-barra';
  const cab = document.createElement('div');
  cab.className = 'hoja-cab';
  const h = document.createElement('h2');
  h.className = 'hoja-titulo';
  h.textContent = titulo;
  const acciones = document.createElement('div');
  acciones.className = 'desliz-acciones';
  const cerrarBtn = document.createElement('button');
  cerrarBtn.type = 'button';
  cerrarBtn.className = 'btn-cerrar';
  cerrarBtn.setAttribute('aria-label', 'Cerrar');
  cerrarBtn.innerHTML = iconoCerrar(14);
  acciones.append(cerrarBtn);
  cab.append(h, acciones);
  asa.append(barra, cab);
  const cuerpo = document.createElement('div');
  cuerpo.className = 'desliz-cuerpo';
  panel.append(asa, cuerpo);
  raiz.append(panel);
  document.body.append(raiz);
  boton.setAttribute('aria-expanded', 'false');

  const alturaMedia = (): number => Math.round(window.innerHeight * 0.45);
  const alturaMaxima = (): number => {
    const estilo = getComputedStyle(raiz);
    const bajo = parseFloat(estilo.bottom) || 0;
    // toda la pantalla: desplegada del todo cubre también la cabecera
    return Math.max(alturaMedia(), window.innerHeight - bajo);
  };
  let grande = false;
  const poner = (px: number): void => void (panel.style.height = `${Math.round(px)}px`);
  const aplicarEstado = (): void => {
    raiz.classList.toggle('desliz-grande', grande);
    poner(grande ? alturaMaxima() : alturaMedia());
  };

  const api: Superficie & { cuerpo: HTMLElement; acciones: HTMLElement; plegar(): void; abrirGrande(): void; alturaOcupada(): number } = {
    cuerpo,
    acciones,
    get abierta() {
      return !raiz.hidden;
    },
    abrir() {
      cerrarOtras(api);
      grande = false;
      raiz.hidden = false;
      aplicarEstado();
      boton.setAttribute('aria-expanded', 'true');
      alAbrir?.();
    },
    cerrar() {
      if (raiz.hidden) return;
      raiz.hidden = true;
      boton.setAttribute('aria-expanded', 'false');
      alCerrar?.();
    },
    alternar() {
      if (raiz.hidden) api.abrir();
      else api.cerrar();
    },
    /** Se abre directamente desplegada del todo (p. ej. una ficha nueva). */
    abrirGrande() {
      api.abrir();
      grande = true;
      aplicarEstado();
    },
    plegar() {
      grande = false;
      if (!raiz.hidden) aplicarEstado();
    },
    /** Píxeles de pantalla que tapa la hoja por abajo (0 si está cerrada): sirve para centrar el mapa en lo que queda a la vista. */
    alturaOcupada() {
      return raiz.hidden ? 0 : Math.max(0, window.innerHeight - panel.getBoundingClientRect().top);
    },
  };
  boton.addEventListener('click', () => api.alternar());
  cerrarBtn.addEventListener('click', () => api.cerrar());
  window.addEventListener('resize', () => !raiz.hidden && aplicarEstado());

  // Durante un arrastre la hoja NO cambia de alto fotograma a fotograma (eso obliga a recalcular el diseño en cada movimiento y en
  // Android hace parpadear la hoja): se mueve con `transform`, que va por la GPU. Solo si el dedo la lleva por encima de su alto actual
  // se le da, una única vez, el alto máximo. Al soltar se fija el alto final y se quita el desplazamiento en el mismo instante.
  let altoPanel = 0;
  let visible = 0;
  const empezarArrastre = (): void => {
    altoPanel = panel.offsetHeight;
    visible = altoPanel;
    raiz.classList.add('desliz-arrastrando');
  };
  const moverA = (v: number): void => {
    const max = alturaMaxima();
    visible = Math.min(max, Math.max(0, v));
    if (visible > altoPanel) {
      altoPanel = max;
      panel.style.height = `${max}px`;
    }
    panel.style.transform = `translateY(${Math.round(altoPanel - visible)}px)`;
  };
  const acabarArrastre = (): void => {
    panel.style.transform = '';
    raiz.classList.remove('desliz-arrastrando');
  };

  // Arrastrar el tirador: sigue al dedo y al soltar se queda en media, en grande o se cierra
  let y0: number | null = null;
  let h0 = 0;
  asa.addEventListener('pointerdown', (ev) => {
    if ((ev.target as HTMLElement).closest('button, input')) return;
    y0 = ev.clientY;
    h0 = panel.offsetHeight;
    empezarArrastre();
    asa.setPointerCapture?.(ev.pointerId);
  });
  asa.addEventListener('pointermove', (ev) => {
    if (y0 === null) return;
    moverA(h0 + (y0 - ev.clientY));
  });
  const soltar = (ev: PointerEvent): void => {
    if (y0 === null) return;
    const alto = visible;
    const dy = y0 - ev.clientY;
    y0 = null;
    acabarArrastre();
    const media = alturaMedia();
    const max = alturaMaxima();
    if (Math.abs(dy) < 6) return aplicarEstado(); // un toque: no cambia nada
    if (alto < media - 70) {
      aplicarEstado();
      return api.cerrar();
    }
    grande = alto > (media + max) / 2;
    aplicarEstado();
  };
  asa.addEventListener('pointerup', soltar);
  asa.addEventListener('pointercancel', soltar);

  if (opts.gestosCuerpo) {
    let activo = false;
    let modo: 'desplegar' | 'plegar' | null = null;
    let ty0 = 0;
    let th0 = 0;
    let scroll0 = 0;
    cuerpo.addEventListener(
      'touchstart',
      (ev) => {
        activo = ev.touches.length === 1 && !(ev.target as HTMLElement).closest('input[type="range"]');
        modo = null;
        ty0 = ev.touches[0]?.clientY ?? 0;
        th0 = panel.offsetHeight;
        scroll0 = cuerpo.scrollTop;
        if (activo) empezarArrastre();
      },
      { passive: true },
    );
    cuerpo.addEventListener(
      'touchmove',
      (ev) => {
        if (!activo) return;
        const dy = (ev.touches[0]?.clientY ?? ty0) - ty0;
        if (modo === null) {
          if (Math.abs(dy) < 8) return;
          if (!grande && dy < 0) modo = 'desplegar';
          else if (grande && dy > 0 && scroll0 <= 0 && cuerpo.scrollTop <= 0) modo = 'plegar';
          else {
            activo = false; // el resto es desplazamiento normal del contenido
            acabarArrastre();
            return;
          }
        }
        ev.preventDefault();
        moverA(Math.max(alturaMedia(), th0 - dy));
      },
      { passive: false },
    );
    const finTactil = (): void => {
      if (!activo || modo === null) {
        if (activo) acabarArrastre();
        activo = false;
        return;
      }
      const alto = visible;
      acabarArrastre();
      grande = modo === 'desplegar' ? alto > alturaMedia() + 40 : alto > alturaMaxima() - 60;
      activo = false;
      modo = null;
      aplicarEstado();
    };
    cuerpo.addEventListener('touchend', finTactil);
    cuerpo.addEventListener('touchcancel', finTactil);
  }

  todas.add(api);
  registrarEscape();
  return api;
}
