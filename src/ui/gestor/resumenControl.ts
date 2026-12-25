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
  for (const [i, h] of ['Especie', 'Puntos', 'Individuos', 'Densidad (ind/m²)'].entries()) {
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
    [etiqueta(e.especie), numero(e.puntos), numero(e.animales), densidad(e.densidad_ind_m2)].forEach((v, i) => tr.append(el('td', i >= 1 ? 'num' : undefined, v)));
    cuerpo.append(tr);
  }
  t.append(cuerpo);
  return t;
}

/** Texto de una línea: «5 puntos · 46 individuos · 0,575 ind/m²». */
export const resumenEnUnaLinea = (c: Pick<ControlNube, 'resumen' | 'registros'>): string =>
  `${c.registros.length} ${c.registros.length === 1 ? 'punto' : 'puntos'} · ${numero(c.resumen.animales_total)} individuos · ${densidad(c.resumen.densidad_ind_m2)} ind/m²`;

const ESTADOS: Record<string, string> = { NINFA: 'Ninfa', ADULTO: 'Adulto', COPULA: 'Cópula', HEMBRA_GRAVIDA: 'Hembra grávida', RODAL_PUESTA: 'Rodal de puesta' };
const textoEstado = (estadio: string, ninfas: string[]): string => {
  if (/^N\d$/.test(estadio)) return `Ninfa ${estadio}`;
  const base = ESTADOS[estadio] ?? estadio;
  return estadio === 'NINFA' && ninfas.length > 0 ? `${base} (${ninfas.join(', ')})` : base;
};

/**
 * Tabla detallada de un área: una fila por punto y especie. La primera columna es el nombre del punto.
 * `puntos` trae el nombre de TODOS los puntos del área, así que salen aunque los filtros del mapa los oculten.
 */
export function tablaPuntos(c: Pick<ControlNube, 'resumen' | 'puntos' | 'registros'>, etiqueta: EtiquetaEspecie): HTMLElement {
  const nombres = new Map((c.puntos ?? []).map((p) => [p.id, p.nombre] as const));
  const nombreDe = (id: string): string => nombres.get(id) ?? id.slice(0, 8).toUpperCase();
  const filas = c.resumen.filas ?? [];
  const conFilas = new Set(filas.map((f) => f.punto));
  const orden = [...c.registros].sort((a, b) => nombreDe(a).localeCompare(nombreDe(b), 'es'));

  const t = el('table', 'datos-tabla datos-mini-tabla');
  const cab = el('tr');
  for (const [i, h] of ['Punto', 'Especie', 'Estado', 'Individuos', 'Densidad (ind/m²)'].entries()) {
    const th = el('th', i >= 3 ? 'num' : undefined, h);
    th.scope = 'col';
    cab.append(th);
  }
  const cabeza = el('thead');
  cabeza.append(cab);
  t.append(cabeza);
  const cuerpo = el('tbody');
  for (const id of orden) {
    const suyas = filas.filter((f) => f.punto === id).sort((a, b) => etiqueta(a.especie).localeCompare(etiqueta(b.especie), 'es'));
    if (suyas.length === 0 && !conFilas.has(id)) {
      const tr = el('tr');
      [nombreDe(id), '—', '—', '—', '—'].forEach((v, i) => tr.append(el('td', i >= 3 ? 'num' : undefined, v)));
      cuerpo.append(tr);
      continue;
    }
    for (const f of suyas) {
      const tr = el('tr');
      [nombreDe(id), etiqueta(f.especie), textoEstado(f.estadio, f.ninfas), numero(f.animales), densidad(f.densidad_ind_m2)].forEach((v, i) => tr.append(el('td', i >= 3 ? 'num' : undefined, v)));
      cuerpo.append(tr);
    }
  }
  t.append(cuerpo);
  return t;
}
