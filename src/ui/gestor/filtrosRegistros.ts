import type { OpcionesFiltro, ResumenRegistro } from '@/data/api/lecturaApi';
import { criteriosActivos, cumpleEspecies, filtroEspeciesVacio, leerNumero, type FiltroEspecies } from '@/domain/formularios/filtroEspecies';

/**
 * Filtros de los controles de la nube, comunes al mapa (panel Filtros) y a la pestaña Datos: estado, técnico, fechas y lo
 * observado (especie, estadio, densidad). Aquí está lo que decide qué controles pasan y el dibujo de los controles de «observado».
 * El estado «Borrador» no se ofrece: un control que no se ha completado en el móvil no llega a la nube.
 */
type Estado = ResumenRegistro['estado'];

export const ESTADOS_WEB: Array<{ id: Estado; texto: string }> = [
  { id: 'COMPLETO', texto: 'Completa' },
  { id: 'VALIDADO', texto: 'Validada' },
];

export interface FiltrosRegistros {
  estados: Set<Estado>;
  tecnico: string;
  desde: string;
  hasta: string;
  observado: FiltroEspecies;
}

export const crearFiltros = (): FiltrosRegistros => ({
  estados: new Set<Estado>(ESTADOS_WEB.map((e) => e.id)),
  tecnico: '',
  desde: '',
  hasta: '',
  observado: filtroEspeciesVacio(),
});

export function copiarFiltros(f: FiltrosRegistros): FiltrosRegistros {
  return {
    estados: new Set(f.estados),
    tecnico: f.tecnico,
    desde: f.desde,
    hasta: f.hasta,
    observado: { especies: new Set(f.observado.especies), estadios: new Set(f.observado.estadios), densMin: f.observado.densMin, densMax: f.observado.densMax },
  };
}

/** Cuántos grupos de filtros están puestos (estado, técnico, fechas, y cada criterio de lo observado). */
export const filtrosPuestos = (f: FiltrosRegistros): number =>
  (f.estados.size < ESTADOS_WEB.length ? 1 : 0) + (f.tecnico ? 1 : 0) + (f.desde || f.hasta ? 1 : 0) + criteriosActivos(f.observado);

export function cumpleFiltros(r: ResumenRegistro, f: FiltrosRegistros): boolean {
  if (!f.estados.has(r.estado)) return false;
  if (f.tecnico && r.tecnico_email !== f.tecnico) return false;
  const t = new Date(r.fecha_hora).getTime();
  if (f.desde && t < new Date(`${f.desde}T00:00:00`).getTime()) return false;
  if (f.hasta && t > new Date(`${f.hasta}T23:59:59.999`).getTime()) return false;
  return cumpleEspecies(r.filas, f.observado);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/** Si el desplegable de especies está abierto (se recuerda entre repintados; uno por pantalla). */
export interface EstadoControles {
  especiesAbierto: boolean;
}

/**
 * Los controles de lo observado: especies detectadas (casillas por grupo), estadio y densidad mínima/máxima.
 * Solo salen las opciones que existen en los registros cargados. `alCambiar` debe repintar los controles.
 */
export function controlesObservado(opts: {
  filtros: FiltrosRegistros;
  registros: ResumenRegistro[];
  opciones: OpcionesFiltro;
  estado: EstadoControles;
  alCambiar: () => void;
}): HTMLElement[] {
  const { registros, opciones, estado } = opts;
  const f = opts.filtros.observado;
  const presentes = new Set(registros.flatMap((r) => r.filas.map((x) => x.clave)));
  const estadiosPresentes = new Set(registros.flatMap((r) => r.filas.map((x) => x.estadio).filter((e): e is string => e !== null)));
  const salida: HTMLElement[] = [];
  const conmutar = <T>(set: Set<T>, v: T): void => {
    if (set.has(v)) set.delete(v);
    else set.add(v);
    opts.alCambiar();
  };

  const esp = opciones.especies.filter((o) => presentes.has(o.clave));
  if (esp.length) {
    const det = el('details', 'filtro-desplegable');
    det.open = estado.especiesAbierto || f.especies.size > 0;
    det.addEventListener('toggle', () => (estado.especiesAbierto = det.open));
    det.append(el('summary', undefined, f.especies.size ? `Especies detectadas (${f.especies.size})` : 'Especies detectadas'));
    const caja = el('div', 'filtro-checks');
    let grupo = '';
    for (const o of [...esp].sort((a, b) => a.grupo.localeCompare(b.grupo, 'es') || a.etiqueta.localeCompare(b.etiqueta, 'es'))) {
      if (o.grupo !== grupo) {
        grupo = o.grupo;
        caja.append(el('div', 'filtro-grupo', grupo));
      }
      const l = el('label', 'filtro-check');
      const c = el('input');
      c.type = 'checkbox';
      c.checked = f.especies.has(o.clave);
      c.addEventListener('change', () => conmutar(f.especies, o.clave));
      l.append(c, el('span', undefined, o.etiqueta));
      caja.append(l);
    }
    det.append(caja);
    salida.push(det);
  }

  const est = opciones.estadios.filter((o) => estadiosPresentes.has(o.codigo));
  if (est.length) {
    salida.push(el('div', 'filtro-grupo', 'Estadio'));
    const chips = el('div', 'det-chips');
    for (const o of est) {
      const b = el('button', 'opcion-cap mini', o.etiqueta);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(f.estadios.has(o.codigo)));
      b.addEventListener('click', () => conmutar(f.estadios, o.codigo));
      chips.append(b);
    }
    salida.push(chips);
  }

  if (registros.some((r) => r.filas.some((x) => x.densidad !== null))) {
    salida.push(el('div', 'filtro-grupo', 'Densidad (ind/m²)'));
    const fila = el('div', 'fila-campo');
    const numero = (valor: number | null, etiqueta: string, alCambiar: (n: number | null) => void): HTMLInputElement => {
      const i = el('input', 'campo-texto');
      i.type = 'text';
      i.inputMode = 'decimal';
      i.placeholder = etiqueta;
      i.setAttribute('aria-label', `Densidad ${etiqueta.toLowerCase()}`);
      i.value = valor === null ? '' : String(valor).replace('.', ',');
      i.addEventListener('change', () => {
        alCambiar(leerNumero(i.value));
        opts.alCambiar();
      });
      return i;
    };
    fila.append(numero(f.densMin, 'Mínima', (n) => (f.densMin = n)), numero(f.densMax, 'Máxima', (n) => (f.densMax = n)));
    salida.push(fila);
    if (criteriosActivos(f) > 1) salida.push(el('p', 'nota', 'Especie, estadio y densidad se aplican a la misma especie observada.'));
  }
  return salida;
}
