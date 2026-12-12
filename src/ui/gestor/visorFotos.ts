import { iconoCerrar, iconoFlechaDer, iconoFlechaIzq } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';

/** Una foto del visor. `url` es null mientras no ha llegado (o si falló): el visor la salta. */
export interface FotoVisor {
  url: string | null;
  pie: string;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  return e;
}

function botonFlecha(lado: 'izq' | 'der', clase: string): HTMLButtonElement {
  const b = el('button', `${clase} visor-flecha visor-flecha-${lado}`);
  b.type = 'button';
  b.setAttribute('aria-label', lado === 'izq' ? 'Foto anterior' : 'Foto siguiente');
  b.title = lado === 'izq' ? 'Anterior (←)' : 'Siguiente (→)';
  b.innerHTML = lado === 'izq' ? iconoFlechaIzq(20) : iconoFlechaDer(20);
  return b;
}

/**
 * Visor de las fotos de un registro: ventana pequeña con flechas (y ← →) para pasar de una foto a otra sin cerrarla;
 * al pulsar la foto se amplía a pantalla completa (con las mismas flechas). `fotos` se lee en cada paso, así que las que
 * llegan después de abrir el visor ya cuentan. Devuelve la función que lo cierra todo.
 */
export function abrirVisorFotos(opts: { etiqueta: string; fotos: FotoVisor[]; inicial: number }): () => void {
  const { fotos } = opts;
  let indice = opts.inicial;
  let pleno: HTMLElement | null = null;

  const cargadas = (): number[] => fotos.flatMap((f, i) => (f.url ? [i] : []));
  /** Siguiente (+1) o anterior (-1) foto ya cargada, dando la vuelta al llegar al final. */
  function mover(paso: 1 | -1): void {
    const ok = cargadas();
    if (ok.length < 2) return;
    const pos = ok.indexOf(indice);
    indice = ok[(pos + paso + ok.length) % ok.length]!;
    pintar();
  }

  // ── Ventana pequeña ──
  const cont = el('div', 'visor');
  const marco = el('div', 'visor-marco');
  const abrirPleno = el('button', 'visor-img-btn');
  abrirPleno.type = 'button';
  abrirPleno.title = 'Ampliar a pantalla completa';
  abrirPleno.setAttribute('aria-label', 'Ampliar a pantalla completa');
  const img = el('img', 'foto-grande');
  img.alt = 'Foto del registro';
  abrirPleno.append(img);
  const ant = botonFlecha('izq', 'visor-flecha-peq');
  const sig = botonFlecha('der', 'visor-flecha-peq');
  marco.append(abrirPleno, ant, sig);
  const pie = el('p', 'nota visor-pie');
  cont.append(marco, pie);
  ant.addEventListener('click', () => mover(-1));
  sig.addEventListener('click', () => mover(1));

  // ── Pantalla completa ──
  const imgPleno = el('img', 'visor-pleno-img');
  imgPleno.alt = 'Foto del registro';
  const piePleno = el('div', 'visor-pleno-pie');
  function cerrarPleno(): void {
    if (!pleno) return;
    const p = pleno;
    pleno = null;
    if (document.fullscreenElement === p) void document.exitFullscreen().catch(() => undefined);
    p.remove();
  }
  function abrirEnPleno(): void {
    if (pleno) return;
    const p = el('div', 'visor-pleno');
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-modal', 'true');
    p.setAttribute('aria-label', 'Foto a pantalla completa');
    const x = el('button', 'visor-pleno-cerrar');
    x.type = 'button';
    x.setAttribute('aria-label', 'Cerrar pantalla completa');
    x.innerHTML = iconoCerrar(18);
    x.addEventListener('click', cerrarPleno);
    const a = botonFlecha('izq', 'visor-flecha-grande');
    const s = botonFlecha('der', 'visor-flecha-grande');
    a.addEventListener('click', () => mover(-1));
    s.addEventListener('click', () => mover(1));
    // Pulsar fuera de la foto (en el fondo) también cierra
    p.addEventListener('click', (ev) => {
      if (ev.target === p) cerrarPleno();
    });
    p.append(imgPleno, piePleno, x, a, s);
    document.body.append(p);
    pleno = p;
    pintar();
    // Pantalla completa real si el navegador lo permite; si no, la capa ya cubre toda la ventana
    void p.requestFullscreen?.().catch(() => undefined);
  }
  abrirPleno.addEventListener('click', abrirEnPleno);
  // Si el usuario sale de la pantalla completa real (Esc del navegador), se cierra también la capa
  const alCambiarPantalla = (): void => {
    if (pleno && !document.fullscreenElement) cerrarPleno();
  };
  document.addEventListener('fullscreenchange', alCambiarPantalla);

  function pintar(): void {
    const f = fotos[indice];
    const ok = cargadas();
    const hay = ok.length > 1;
    if (f?.url) {
      img.src = f.url;
      imgPleno.src = f.url;
    }
    const texto = `${ok.indexOf(indice) + 1} / ${ok.length}${f?.pie ? ` · ${f.pie}` : ''}`;
    pie.textContent = texto;
    piePleno.textContent = texto;
    for (const b of cont.querySelectorAll<HTMLButtonElement>('.visor-flecha')) b.hidden = !hay;
    for (const b of pleno?.querySelectorAll<HTMLButtonElement>('.visor-flecha') ?? []) b.hidden = !hay;
  }

  // Teclado: Esc cierra primero la pantalla completa (sin llegar al modal) y ← → pasan de foto
  const alTeclado = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && pleno) {
      ev.stopImmediatePropagation();
      cerrarPleno();
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      mover(-1);
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      mover(1);
    }
  };
  window.addEventListener('keydown', alTeclado, true);

  const modal = abrirModal({
    etiqueta: opts.etiqueta,
    titulo: 'Foto',
    contenido: cont,
    alCerrar: () => {
      cerrarPleno();
      window.removeEventListener('keydown', alTeclado, true);
      document.removeEventListener('fullscreenchange', alCambiarPantalla);
    },
  });
  pintar();
  return modal.cerrar;
}
