import { iconoDescargar } from '@/ui/shared/iconos';

export interface OpcionDescarga {
  texto: string;
  /** Si el usuario no tiene permiso, la opción no se ofrece. */
  permitida: boolean;
  accion: () => void | Promise<void>;
}

/**
 * Botón único «Descargar» con un menú de opciones (CSV, SHP, Fotos, Informe…). Devuelve null si ninguna está permitida.
 * Mientras una opción tarda (p. ej. las fotos), el botón se bloquea y muestra el progreso.
 */
export function crearMenuDescargas(opciones: OpcionDescarga[]): { elemento: HTMLElement; progreso(texto: string | null): void } | null {
  const ofrecidas = opciones.filter((o) => o.permitida);
  if (ofrecidas.length === 0) return null;
  const raiz = document.createElement('div');
  raiz.className = 'menu-desc';
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'btn btn-suave btn-mini';
  boton.setAttribute('aria-haspopup', 'menu');
  boton.setAttribute('aria-expanded', 'false');
  const etiqueta = document.createElement('span');
  etiqueta.textContent = 'Descargar';
  boton.insertAdjacentHTML('beforeend', iconoDescargar(14));
  boton.append(etiqueta);
  const lista = document.createElement('div');
  lista.className = 'menu-desc-lista';
  lista.setAttribute('role', 'menu');
  lista.hidden = true;

  const cerrar = (): void => {
    lista.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
  };
  for (const o of ofrecidas) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'menu-desc-op';
    b.setAttribute('role', 'menuitem');
    b.textContent = o.texto;
    b.addEventListener('click', () => {
      cerrar();
      void o.accion();
    });
    lista.append(b);
  }
  boton.addEventListener('click', () => {
    lista.hidden = !lista.hidden;
    boton.setAttribute('aria-expanded', String(!lista.hidden));
  });
  document.addEventListener('click', (ev) => {
    if (!lista.hidden && !raiz.contains(ev.target as Node)) cerrar();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !lista.hidden) {
      cerrar();
      boton.focus();
    }
  });
  raiz.append(boton, lista);
  return {
    elemento: raiz,
    progreso(texto) {
      boton.disabled = texto !== null;
      etiqueta.textContent = texto ?? 'Descargar';
    },
  };
}
