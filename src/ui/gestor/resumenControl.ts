import type { ControlNube, ResumenControl } from '@/domain/controles/tipos';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export const numero = (n: number, dec = 0): string => n.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
/** Densidad en ind/m² con hasta 3 decimales («0,575»). */
export const densidad = (n: number): string => numero(n, n === 0 ? 0 : 3);

/** Etiqueta legible de una especie a partir de su código (las etiquetas salen de las definiciones de formulario). */
export type EtiquetaEspecie = (codigo: string) => string;

/** Cuadro de densidad POR ESPECIE de un control: animales de la especie / (superficie de los puntos donde aparece). */
export function tablaEspecies(r: ResumenControl, etiqueta: EtiquetaEspecie): HTMLElement {
  if (r.especies.length === 0) return el('p', 'nota', 'Ninguna especie de saltamontes registrada en estos puntos.');
  const t = el('table', 'datos-tabla datos-mini-tabla');
  const cab = el('tr');
  for (const [i, h] of ['Especie', 'Puntos', 'Individuos', 'Superficie (m²)', 'Densidad (ind/m²)'].entries()) {
    const th = el('th', i >= 1 ? 'num' : undefined, h);
    th.scope = 'col';
    cab.append(th);
  }
  const cabeza = el('thead');
  cabeza.append(cab);
  t.append(cabeza);
  const cuerpo = el('tbody');
  for (const e of r.especies) {
    const tr = el('tr');
    [etiqueta(e.especie), numero(e.puntos), numero(e.animales), numero(e.superficie_m2), densidad(e.densidad_ind_m2)].forEach((v, i) => tr.append(el('td', i >= 1 ? 'num' : undefined, v)));
    cuerpo.append(tr);
  }
  t.append(cuerpo);
  return t;
}

/** Texto de una línea: «5 puntos · 46 individuos · 0,575 ind/m²». */
export const resumenEnUnaLinea = (c: Pick<ControlNube, 'resumen' | 'registros'>): string =>
  `${c.registros.length} ${c.registros.length === 1 ? 'punto' : 'puntos'} · ${numero(c.resumen.animales_total)} individuos · ${densidad(c.resumen.densidad_ind_m2)} ind/m²`;
