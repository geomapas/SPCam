import { MAPAS_BASE, type GestorCapas } from '@/domain/capas';
import { puede } from '@/domain/permisos';
import { miniaturaDe } from './miniaturas';
import { crearPopover, type Anclaje } from './superficies';

/** Las tarjetas «Ortofoto | Mapa» con su miniatura; `alElegir` se llama después de cambiar la base. */
function crearOpcionesBase(gestor: GestorCapas, alElegir: () => void): { lista: HTMLElement; marcar(base: string): void } {
  const lista = document.createElement('div');
  lista.className = 'base-opciones';
  lista.setAttribute('role', 'radiogroup');
  lista.setAttribute('aria-label', 'Mapa base');
  const tarjetas = new Map<string, HTMLButtonElement>();
  for (const m of MAPAS_BASE) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'base-opcion';
    b.setAttribute('role', 'radio');
    const mini = document.createElement('div');
    mini.className = 'base-mini';
    mini.innerHTML = miniaturaDe(m.icono);
    const t = document.createElement('span');
    t.textContent = m.nombre;
    b.append(mini, t);
    b.addEventListener('click', () => {
      gestor.cambiarBase(m.id);
      alElegir();
    });
    tarjetas.set(m.id, b);
    lista.append(b);
  }
  return { lista, marcar: (base) => tarjetas.forEach((b, id) => b.setAttribute('aria-checked', String(id === base))) };
}

/** Escritorio: el selector de mapa base vive en Ajustes (la ruletita) como una fila más. null si el usuario no puede cambiarlo. */
export function crearFilaMapaBase(gestor: GestorCapas): HTMLElement | null {
  if (!puede('cambiar_mapa_base')) return null;
  const fila = document.createElement('div');
  fila.className = 'aj-bloque';
  const titulo = document.createElement('span');
  titulo.className = 'aj-titulo';
  titulo.textContent = 'Mapa base';
  const { lista, marcar } = crearOpcionesBase(gestor, () => undefined);
  fila.append(titulo, lista);
  marcar(gestor.estado.base);
  gestor.suscribir((e) => marcar(e.base));
  return fila;
}

/**
 * Selector de mapa base: la miniatura del dock muestra el actual y, al tocarla, un popover ofrece las opciones
 * como tarjetas con miniatura. Al elegir una se cierra.
 */
export function montarSelectorBase(opts: {
  gestor: GestorCapas;
  boton: HTMLButtonElement;
  pintarBoton: (svg: string, rotulo: string) => void;
  /** Escritorio: abrir pegado a un elemento en vez de sobre el dock */
  anclado?: Anclaje;
}): void {
  const { gestor, boton, pintarBoton } = opts;
  if (!puede('cambiar_mapa_base')) {
    boton.hidden = true;
    return;
  }

  const { lista, marcar: marcarTarjetas } = crearOpcionesBase(gestor, () => pop.cerrar());
  const pop = crearPopover({ boton, zona: opts.anclado ? 'anclado' : 'dock', anclado: opts.anclado, alinear: opts.anclado ? 'fin' : 'inicio', etiqueta: 'Mapa base', contenido: lista });

  const pintar = (base: string): void => {
    const def = MAPAS_BASE.find((m) => m.id === base);
    if (def) pintarBoton(miniaturaDe(def.icono), def.etiqueta);
    marcarTarjetas(base);
  };
  pintar(gestor.estado.base);
  gestor.suscribir((e) => pintar(e.base));
}
