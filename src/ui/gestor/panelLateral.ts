import { iconoCerrar } from '@/ui/shared/iconos';
import type { Superficie } from '@/ui/shared/superficies';

export interface PanelLateral extends Superficie {
  /** Zona de contenido del panel (con scroll). */
  readonly cuerpo: HTMLElement;
  /** El <aside>: se oculta con `hidden` al salir de la pestaña del mapa (el estado abierto/cerrado se guarda aparte). */
  readonly elemento: HTMLElement;
  /** Se llama cada vez que el panel se abre o se cierra. */
  alCambiar(fn: (abierto: boolean) => void): void;
}

/**
 * Panel lateral acoplado del mapa (escritorio): ocupa toda la altura bajo la barra, a la izquierda o a la derecha,
 * y estrecha el mapa en vez de tapar parte de él. Capas y Filtros usan este mismo componente, así que comparten
 * ancho (`--g-panel`), cabecera y aspecto. No lleva botón de cerrar: se abre y se cierra con su botón de la barra
 * superior, que se marca activo (`aria-pressed`) mientras el panel está abierto.
 * Mientras está abierto, `body` lleva la clase `g-izq-abierto` o `g-der-abierto`, que reserva su ancho en `--g-izq` / `--g-der`.
 */
export function crearPanelLateral(opts: {
  lado: 'izq' | 'der';
  titulo: string;
  /** SVG del icono de la cabecera. */
  icono: string;
  /** Botón de la barra que lo abre y lo cierra. Sin botón, el panel lo abre y lo cierra el código (y lleva su propia X). */
  boton?: HTMLButtonElement;
  /** Clase extra del <aside> (p. ej. para apilarlo sobre otro). */
  clase?: string;
  abierto?: boolean;
}): PanelLateral {
  const { lado, titulo, icono, boton } = opts;
  const aside = document.createElement('aside');
  aside.className = `g-panel g-panel-${lado}${opts.clase ? ` ${opts.clase}` : ''}`;
  aside.setAttribute('aria-label', titulo);
  aside.innerHTML = `
    <div class="g-panel-cab"><span class="g-panel-titulo">${icono}<span class="g-panel-titulo-texto"></span></span>${boton ? '' : '<button class="btn-cerrar g-panel-x" type="button" aria-label="Cerrar" title="Cerrar"></button>'}</div>
    <div class="g-panel-cuerpo"></div>`;
  aside.querySelector('.g-panel-titulo-texto')!.textContent = titulo;
  const cuerpo = aside.querySelector<HTMLElement>('.g-panel-cuerpo')!;
  document.body.append(aside);
  const equis = aside.querySelector<HTMLButtonElement>('.g-panel-x');
  if (equis) equis.innerHTML = iconoCerrar(14);

  const claseBody = `g-${lado}-abierto`;
  const observadores: Array<(abierto: boolean) => void> = [];
  let abierta = false;
  const fijar = (valor: boolean): void => {
    abierta = valor;
    aside.dataset.abierto = String(valor);
    if (boton) {
      document.body.classList.toggle(claseBody, valor);
      boton.setAttribute('aria-pressed', String(valor));
      boton.setAttribute('aria-expanded', String(valor));
    }
    observadores.forEach((fn) => fn(valor));
  };
  boton?.addEventListener('click', () => fijar(!abierta));
  equis?.addEventListener('click', () => fijar(false));
  fijar(opts.abierto ?? false);

  return {
    cuerpo,
    elemento: aside,
    get abierta() {
      return abierta;
    },
    abrir: () => fijar(true),
    cerrar: () => fijar(false),
    alternar: () => fijar(!abierta),
    alCambiar: (fn) => observadores.push(fn),
  };
}
