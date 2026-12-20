import { puede } from '@/domain/permisos';
import { fijarControlesVisibles, controlesVisibles, EVENTO_VENTANA, fijarVentanaDias, OPCIONES_DIAS, textoDias, ventanaDias, DIAS_POR_DEFECTO } from '@/domain/ventanaControles';
import type { CapaExtra } from './panelCapas';

/**
 * Ajuste «Controles al abrir» (fila para Ajustes, web y móvil) y capa «Controles / Prospecciones» (interruptor para «Capas temáticas»).
 * Las dos cosas limitan cuántos puntos se pintan en el mapa: por defecto, los de la última semana. Estado común: `domain/ventanaControles`.
 */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/** Fila de Ajustes: elegir cuántos días hacia atrás se pintan al abrir la app. */
export function crearFilaVentanaControles(): HTMLElement {
  const fila = el('div', 'aj-bloque');
  fila.append(el('span', 'aj-titulo', 'Controles al abrir'));
  const selector = el('select', 'campo-texto');
  selector.setAttribute('aria-label', 'Controles que se pintan al abrir');
  for (const d of OPCIONES_DIAS.filter((x) => puede('ver_ventana_completa_fechas') || (x > 0 && x <= DIAS_POR_DEFECTO))) {
    const o = el('option', undefined, d === 0 ? textoDias(0) : `Últimos ${textoDias(d)}${d === DIAS_POR_DEFECTO ? ' (por defecto)' : ''}`);
    o.value = String(d);
    selector.append(o);
  }
  const nota = el('p', 'nota');
  const pintar = (): void => {
    const d = ventanaDias();
    // Un valor que no está en la lista (guardado a mano) también se ofrece
    if (![...selector.options].some((o) => Number(o.value) === d)) {
      const o = el('option', undefined, `Últimos ${textoDias(d)}`);
      o.value = String(d);
      selector.append(o);
    }
    selector.value = String(d);
    nota.textContent = d === 0 ? 'Se pintan todos los controles de la campaña (con muchos puntos el mapa puede ir más lento).' : 'Solo se pintan los controles de ese periodo.';
  };
  selector.addEventListener('change', () => fijarVentanaDias(Number(selector.value)));
  window.addEventListener(EVENTO_VENTANA, pintar);
  pintar();
  fila.append(selector, nota);
  return fila;
}

/** Capa «Controles / Prospecciones»: se enciende y se apaga desde «Capas temáticas». Apagada, no se descarga ni se pinta nada. */
export function crearCapaControlesExtra(): CapaExtra {
  const fila = el('div', 'fila');
  const izq = el('div', 'fila-izq');
  const punto = el('span', 'punto');
  const ambar = getComputedStyle(document.documentElement).getPropertyValue('--ambar-vivo').trim() || '#f59e0b';
  punto.style.background = ambar;
  punto.style.boxShadow = `0 0 0 2px ${ambar}`;
  izq.append(punto, el('span', 'fila-nombre', 'Controles / Prospecciones'));
  const der = el('div', 'fila-der');
  const caja = el('label', 'interruptor');
  const input = el('input');
  input.type = 'checkbox';
  input.setAttribute('aria-label', 'Controles / Prospecciones');
  input.checked = controlesVisibles();
  input.addEventListener('change', () => fijarControlesVisibles(input.checked));
  caja.append(input, el('span', 'interruptor-pista'));
  der.append(caja);
  fila.append(izq, der);
  // Si cambia desde otro sitio (p. ej. «Encender la capa» del panel de Filtros), el interruptor lo refleja
  window.addEventListener(EVENTO_VENTANA, () => (input.checked = controlesVisibles()));
  return {
    id: 'controles.prospecciones',
    nombre: 'Controles / Prospecciones',
    color: ambar,
    fila,
    // Quitarla de la lista (ruletita) la apaga, como las demás capas
    apagar: () => fijarControlesVisibles(false),
  };
}
