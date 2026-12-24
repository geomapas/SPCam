import type { OpcionesFiltro, ResumenRegistro } from '@/data/api/lecturaApi';
import { desdeVentana } from '@/domain/ventanaControles';
import { iconoFlechaDer } from '@/ui/shared/iconos';
import { criteriosActivos, cumpleEspecies, filtroEspeciesVacio, leerNumero, type FiltroEspecies } from '@/domain/formularios/filtroEspecies';

/**
 * Filtros de los controles de la nube, comunes al mapa (panel Filtros) y a la pestaña Datos: estado, técnico, fechas y lo
 * observado (especie, estadio, densidad). Aquí está lo que decide qué controles pasan y la barra de filtros: una fila de botones,
 * cada uno con su desplegable (varias opciones a la vez), para que ocupe poco aunque haya muchas fichas y especies.
 * El estado «Borrador» no se ofrece: un control que no se ha completado en el móvil no llega a la nube.
 */
type Estado = ResumenRegistro['estado'];

export const ESTADOS_WEB: Array<{ id: Estado; texto: string }> = [
  { id: 'COMPLETO', texto: 'Completa' },
  { id: 'VALIDADO', texto: 'Validada' },
];

/** Qué se muestra: todo, solo los puntos (fichas) o solo las áreas (polígonos que unen puntos). */
export type TipoVista = 'TOTAL' | 'PUNTOS' | 'AREAS';
export const TIPOS_VISTA: Array<{ id: TipoVista; texto: string }> = [
  { id: 'TOTAL', texto: 'Total' },
  { id: 'PUNTOS', texto: 'Puntos' },
  { id: 'AREAS', texto: 'Áreas' },
];

export interface FiltrosRegistros {
  tipo: TipoVista;
  estados: Set<Estado>;
  tecnicos: Set<string>;
  desde: string;
  hasta: string;
  observado: FiltroEspecies;
}

/** Filtros de partida: la fecha «desde» es la del ajuste «Controles al abrir» (por defecto, la última semana); 'Quitar filtros' los deja sin límite. */
export const crearFiltros = (): FiltrosRegistros => ({
  tipo: 'TOTAL',
  estados: new Set<Estado>(ESTADOS_WEB.map((e) => e.id)),
  tecnicos: new Set<string>(),
  desde: desdeVentana(),
  hasta: '',
  observado: filtroEspeciesVacio(),
});

/**
 * ¿Lo que se descargó (desde `cargadoDesde`, '' = todo) basta para estos filtros? Si el usuario amplía la fecha hacia atrás hay que
 * volver a pedir a la nube, porque la web solo descarga la ventana que se le pide.
 */
export const cargadoBasta = (cargadoDesde: string, f: { desde: string }): boolean => cargadoDesde === '' || (f.desde !== '' && f.desde >= cargadoDesde);

/** Deja los filtros sin nada puesto, en el mismo objeto (la barra de filtros guarda referencias a sus conjuntos). */
export function restablecerFiltros(f: FiltrosRegistros): void {
  f.tipo = 'TOTAL';
  f.estados.clear();
  for (const e of ESTADOS_WEB) f.estados.add(e.id);
  f.tecnicos.clear();
  f.desde = '';
  f.hasta = '';
  f.observado.especies.clear();
  f.observado.estadios.clear();
  f.observado.densMin = null;
  f.observado.densMax = null;
}

export function copiarFiltros(f: FiltrosRegistros): FiltrosRegistros {
  return {
    tipo: f.tipo,
    estados: new Set(f.estados),
    tecnicos: new Set(f.tecnicos),
    desde: f.desde,
    hasta: f.hasta,
    observado: { especies: new Set(f.observado.especies), estadios: new Set(f.observado.estadios), densMin: f.observado.densMin, densMax: f.observado.densMax },
  };
}

/** Cuántos grupos de filtros están puestos (estado, técnico, fechas, y cada criterio de lo observado). */
export const filtrosPuestos = (f: FiltrosRegistros): number =>
  (f.tipo !== 'TOTAL' ? 1 : 0) + (f.estados.size < ESTADOS_WEB.length ? 1 : 0) + (f.tecnicos.size ? 1 : 0) + (f.desde || f.hasta ? 1 : 0) + criteriosActivos(f.observado);

export function cumpleFiltros(r: ResumenRegistro, f: FiltrosRegistros): boolean {
  if (!f.estados.has(r.estado)) return false;
  if (f.tecnicos.size && !f.tecnicos.has(r.tecnico_email)) return false;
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

export interface BarraFiltros {
  elemento: HTMLElement;
  /** Vuelve a escribir en los botones lo que está elegido (tras «Quitar filtros» o un cambio desde fuera). */
  actualizar(): void;
}

/** Solo un desplegable abierto a la vez. */
let abierto: { cerrar(): void } | null = null;

const corta = (iso: string): string => {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${(a ?? '').slice(2)}`;
};
export const localISO = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = (n: number): string => String(n).replace('.', ',');

export interface DefFiltro {
  id: string;
  etiqueta: string;
  /** Lo elegido, en pocas palabras (null = sin filtrar). */
  resumen(): string | null;
  /** Rellena el desplegable; `cambio` avisa de que algo cambió. */
  construir(cuerpo: HTMLElement, cambio: () => void): void;
  quitar(): void;
  /** Si no hay nada que filtrar (p. ej. aún no hay densidades), el botón no sale. */
  visible?: boolean;
}

export function filaCheck(texto: string, marcada: boolean, alMarcar: (v: boolean) => void): HTMLLabelElement {
  const l = el('label', 'filtro-check');
  const c = el('input');
  c.type = 'checkbox';
  c.checked = marcada;
  c.addEventListener('change', () => alMarcar(c.checked));
  l.append(c, el('span', undefined, texto));
  return l;
}
export function conmutar<T>(set: Set<T>, v: T, on: boolean): void {
  if (on) set.add(v);
  else set.delete(v);
}
const lista = (set: Set<string>, nombre: (k: string) => string): string | null =>
  set.size === 0 ? null : set.size === 1 ? nombre([...set][0]!) : `${set.size}`;

/** Filtro «Técnico»: varios a la vez. `todos` = los técnicos que se pueden elegir. */
export function defTecnicos(elegidos: Set<string>, todos: Array<{ valor: string; etiqueta: string }>): DefFiltro {
  const nombre = new Map(todos.map((t) => [t.valor, t.etiqueta]));
  return {
    id: 'tecnico',
    etiqueta: 'Técnico',
    resumen: () => lista(elegidos, (k) => nombre.get(k) ?? k),
    construir: (c, cambio) => {
      for (const t of todos) c.append(filaCheck(t.etiqueta, elegidos.has(t.valor), (v) => (conmutar(elegidos, t.valor, v), cambio())));
    },
    quitar: () => elegidos.clear(),
  };
}

/** Filtro «Fecha»: desde / hasta (AAAA-MM-DD) y atajos Hoy / 7 / 30 días. Escribe en `f`. */
export function defFecha(f: { desde: string; hasta: string }): DefFiltro {
  return {
    id: 'fecha',
    etiqueta: 'Fecha',
    resumen: () => (f.desde && f.hasta ? `${corta(f.desde)} – ${corta(f.hasta)}` : f.desde ? `desde ${corta(f.desde)}` : f.hasta ? `hasta ${corta(f.hasta)}` : null),
    construir: (c, cambio) => {
      const rapidos = el('div', 'det-chips');
      const campo = (valor: string, etiqueta: string, alCambiar: (v: string) => void): HTMLElement => {
        const g = el('label', 'filtro-campo');
        const i = el('input', 'campo-texto');
        i.type = 'date';
        i.value = valor;
        i.addEventListener('change', () => (alCambiar(i.value), cambio()));
        g.append(el('span', 'filtro-grupo', etiqueta), i);
        return g;
      };
      const desde = campo(f.desde, 'Desde', (v) => (f.desde = v));
      const hasta = campo(f.hasta, 'Hasta', (v) => (f.hasta = v));
      // Cada acceso rápido es un rango (desde, hasta); el que coincide con las fechas actuales se ve «Seleccionado» (verde)
      const rango = (dias: number): { desde: string; hasta: string } => {
        const hoy = new Date();
        return { hasta: dias === 0 ? localISO(hoy) : '', desde: localISO(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias)) };
      };
      const chips: Array<{ b: HTMLButtonElement; dias: number }> = [];
      const marcar = (): void => {
        for (const { b, dias } of chips) {
          const r = rango(dias);
          b.setAttribute('aria-pressed', String(f.desde === r.desde && f.hasta === r.hasta));
        }
      };
      desde.querySelector('input')!.addEventListener('change', marcar);
      hasta.querySelector('input')!.addEventListener('change', marcar);
      const rapido = (texto: string, dias: number): void => {
        const b = el('button', 'opcion-cap mini', texto);
        b.type = 'button';
        chips.push({ b, dias });
        b.addEventListener('click', () => {
          const r = rango(dias);
          f.desde = r.desde;
          f.hasta = r.hasta;
          (desde.querySelector('input') as HTMLInputElement).value = f.desde;
          (hasta.querySelector('input') as HTMLInputElement).value = f.hasta;
          marcar();
          cambio();
        });
        rapidos.append(b);
      };
      rapido('Hoy', 0);
      rapido('Últimos 7 días', 7);
      rapido('Últimos 30 días', 30);
      marcar();
      c.append(rapidos, desde, hasta);
    },
    quitar: () => ((f.desde = ''), (f.hasta = '')),
  };
}

/**
 * Una sola fila: [buscador] Estado · Técnico · Fecha · Especies · Estadio · Densidad. Cada botón abre un desplegable con
 * casillas (o dos fechas / dos números). Al elegir, el desplegable sigue abierto para marcar varias; `alCambiar` repinta
 * SOLO los resultados (no la barra), así que el desplegable no se cierra.
 */
export function crearBarraFiltros(opts: {
  filtros: FiltrosRegistros;
  registros: ResumenRegistro[];
  opciones: OpcionesFiltro;
  alCambiar: () => void;
  buscador?: { valor: string; alCambiar(v: string): void };
}): BarraFiltros {
  const { filtros: f, registros, opciones } = opts;
  const raiz = el('div', 'filtros-barra');

  if (opts.buscador) {
    const b = el('input', 'campo-texto filtros-buscar');
    b.type = 'search';
    b.placeholder = 'Buscar por punto o técnico';
    b.setAttribute('aria-label', 'Buscar');
    b.value = opts.buscador.valor;
    b.addEventListener('input', () => opts.buscador!.alCambiar(b.value));
    raiz.append(b);
  }

  const fila = filaCheck;
  const o = f.observado;
  const tecnicos = [...new Map(registros.map((r) => [r.tecnico_email, r.tecnico_nombre] as const))].map(([valor, etiqueta]) => ({ valor, etiqueta })).sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
  const presentes = new Set(registros.flatMap((r) => r.filas.map((x) => x.clave)));
  const estadiosPresentes = new Set(registros.flatMap((r) => r.filas.map((x) => x.estadio).filter((e): e is string => e !== null)));
  const espOpc = opciones.especies.filter((x) => presentes.has(x.clave));
  const estOpc = opciones.estadios.filter((x) => estadiosPresentes.has(x.codigo));
  const etiquetaEsp = new Map(opciones.especies.map((x) => [x.clave, x.etiqueta]));
  const etiquetaEst = new Map(opciones.estadios.map((x) => [x.codigo, x.etiqueta]));
  const hayDensidad = registros.some((r) => r.filas.some((x) => x.densidad !== null));
  const nota = 'Especie, estadio y densidad se aplican a la misma especie observada.';

  const defs: DefFiltro[] = [
    {
      id: 'tipo',
      etiqueta: 'Mostrar',
      resumen: () => (f.tipo === 'TOTAL' ? null : TIPOS_VISTA.find((t) => t.id === f.tipo)!.texto),
      construir: (c, cambio) => {
        for (const t of TIPOS_VISTA) {
          const l = el('label', 'filtro-check');
          const i = el('input');
          i.type = 'radio';
          i.name = 'filtro-tipo';
          i.checked = f.tipo === t.id;
          i.addEventListener('change', () => {
            if (i.checked) {
              f.tipo = t.id;
              cambio();
            }
          });
          l.append(i, el('span', undefined, t.texto));
          c.append(l);
        }
      },
      quitar: () => {
        f.tipo = 'TOTAL';
      },
    },
    {
      id: 'estado',
      etiqueta: 'Estado',
      resumen: () => (f.estados.size >= ESTADOS_WEB.length ? null : ESTADOS_WEB.filter((e) => f.estados.has(e.id)).map((e) => e.texto).join(', ') || 'ninguno'),
      construir: (c, cambio) => {
        for (const e of ESTADOS_WEB) c.append(fila(e.texto, f.estados.has(e.id), (v) => (conmutar(f.estados, e.id, v), cambio())));
      },
      quitar: () => {
        f.estados.clear();
        for (const e of ESTADOS_WEB) f.estados.add(e.id);
      },
    },
    defTecnicos(f.tecnicos, tecnicos),
    defFecha(f),
    {
      id: 'especies',
      etiqueta: 'Especies',
      visible: espOpc.length > 0,
      resumen: () => lista(o.especies, (k) => etiquetaEsp.get(k) ?? k),
      construir: (c, cambio) => {
        const buscar = el('input', 'campo-texto');
        buscar.type = 'search';
        buscar.placeholder = 'Buscar especie';
        buscar.setAttribute('aria-label', 'Buscar especie');
        const caja = el('div', 'filtro-checks');
        const filas: Array<{ nodo: HTMLElement; texto: string }> = [];
        const cabeceras: Array<{ nodo: HTMLElement; hijos: HTMLElement[] }> = [];
        let actual: { nodo: HTMLElement; hijos: HTMLElement[] } | null = null;
        // el orden es el del formulario (la API lo manda así): grupos y especies tal como salen en la ficha
        for (const x of espOpc) {
          if (!actual || actual.nodo.textContent !== x.grupo) {
            actual = { nodo: el('div', 'filtro-grupo', x.grupo), hijos: [] };
            cabeceras.push(actual);
            caja.append(actual.nodo);
          }
          const l = fila(x.etiqueta, o.especies.has(x.clave), (v) => (conmutar(o.especies, x.clave, v), cambio()));
          actual.hijos.push(l);
          filas.push({ nodo: l, texto: `${x.etiqueta} ${x.grupo}`.toLowerCase() });
          caja.append(l);
        }
        buscar.addEventListener('input', () => {
          const t = buscar.value.trim().toLowerCase();
          for (const x of filas) x.nodo.hidden = t !== '' && !x.texto.includes(t);
          for (const g of cabeceras) g.nodo.hidden = g.hijos.every((h) => h.hidden);
        });
        c.append(buscar, caja);
      },
      quitar: () => o.especies.clear(),
    },
    {
      id: 'estadio',
      etiqueta: 'Estadio',
      visible: estOpc.length > 0,
      resumen: () => lista(o.estadios, (k) => etiquetaEst.get(k) ?? k),
      construir: (c, cambio) => {
        for (const x of estOpc) c.append(fila(x.etiqueta, o.estadios.has(x.codigo), (v) => (conmutar(o.estadios, x.codigo, v), cambio())));
        c.append(el('p', 'nota', nota));
      },
      quitar: () => o.estadios.clear(),
    },
    {
      id: 'densidad',
      etiqueta: 'Densidad',
      visible: hayDensidad,
      resumen: () => (o.densMin !== null && o.densMax !== null ? `${num(o.densMin)} – ${num(o.densMax)}` : o.densMin !== null ? `≥ ${num(o.densMin)}` : o.densMax !== null ? `≤ ${num(o.densMax)}` : null),
      construir: (c, cambio) => {
        const campo = (valor: number | null, etiqueta: string, alCambiar: (n: number | null) => void): HTMLElement => {
          const g = el('label', 'filtro-campo');
          const i = el('input', 'campo-texto');
          i.type = 'text';
          i.inputMode = 'decimal';
          i.placeholder = 'ind/m²';
          i.value = valor === null ? '' : num(valor);
          i.addEventListener('change', () => (alCambiar(leerNumero(i.value)), cambio()));
          g.append(el('span', 'filtro-grupo', etiqueta), i);
          return g;
        };
        c.append(campo(o.densMin, 'Mínima (ind/m²)', (n) => (o.densMin = n)), campo(o.densMax, 'Máxima (ind/m²)', (n) => (o.densMax = n)), el('p', 'nota', nota));
      },
      quitar: () => ((o.densMin = null), (o.densMax = null)),
    },
  ];

  const actualizar = montarDesplegables(raiz, defs, opts.alCambiar);
  return { elemento: raiz, actualizar };
}

/**
 * Pinta en `raiz` un botón por filtro, cada uno con su desplegable, y devuelve la función que reescribe lo elegido en los botones.
 * Es lo común a los filtros de los controles y a los de los recorridos del mapa.
 */
export function montarDesplegables(raiz: HTMLElement, defs: DefFiltro[], alCambiar: () => void): () => void {
  const botones: Array<{ def: DefFiltro; boton: HTMLButtonElement }> = [];
  const pintarBoton = (def: DefFiltro, boton: HTMLButtonElement): void => {
    const r = def.resumen();
    boton.replaceChildren(el('span', 'filtro-boton-texto', r ? `${def.etiqueta}: ${r}` : def.etiqueta));
    boton.insertAdjacentHTML('beforeend', `<span class="filtro-flecha">${iconoFlechaDer(12)}</span>`);
    boton.classList.toggle('activo', r !== null);
  };
  const actualizar = (): void => botones.forEach((b) => pintarBoton(b.def, b.boton));

  for (const def of defs) {
    if (def.visible === false) continue;
    const boton = el('button', 'filtro-boton');
    boton.type = 'button';
    boton.setAttribute('aria-haspopup', 'dialog');
    boton.setAttribute('aria-expanded', 'false');
    botones.push({ def, boton });
    pintarBoton(def, boton);
    boton.addEventListener('click', () => {
      if (abierto && boton.getAttribute('aria-expanded') === 'true') return abierto.cerrar();
      abrir(def, boton);
    });
    raiz.append(boton);
  }

  function abrir(def: DefFiltro, boton: HTMLButtonElement): void {
    abierto?.cerrar();
    const panel = el('div', 'filtro-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', def.etiqueta);
    const cuerpo = el('div', 'filtro-panel-cuerpo');
    const cambio = (): void => {
      actualizar();
      alCambiar();
    };
    def.construir(cuerpo, cambio);
    const pie = el('div', 'filtro-panel-pie');
    const quitar = el('button', 'btn btn-suave btn-mini', 'Quitar');
    quitar.type = 'button';
    quitar.addEventListener('click', () => {
      def.quitar();
      cuerpo.replaceChildren();
      def.construir(cuerpo, cambio);
      cambio();
    });
    const listo = el('button', 'btn btn-acento btn-mini', 'Listo');
    listo.type = 'button';
    pie.append(quitar, listo);
    panel.append(cuerpo, pie);
    document.body.append(panel);

    const r = boton.getBoundingClientRect();
    const ancho = Math.min(300, window.innerWidth - 16);
    panel.style.width = `${ancho}px`;
    panel.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8))}px`;
    panel.style.top = `${r.bottom + 6}px`;
    panel.style.maxHeight = `${Math.max(160, window.innerHeight - r.bottom - 18)}px`;
    boton.setAttribute('aria-expanded', 'true');

    const fuera = (ev: Event): void => {
      const ruta = ev.composedPath();
      if (!ruta.includes(panel) && !ruta.includes(boton)) cerrar();
    };
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') cerrar();
    };
    const desplazado = (ev: Event): void => {
      if (!ev.composedPath().includes(panel)) cerrar();
    };
    function cerrar(): void {
      panel.remove();
      boton.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', fuera, true);
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('scroll', desplazado, true);
      window.removeEventListener('resize', cerrar);
      if (abierto === yo) abierto = null;
    }
    const yo = { cerrar };
    abierto = yo;
    listo.addEventListener('click', cerrar);
    document.addEventListener('pointerdown', fuera, true);
    document.addEventListener('keydown', tecla);
    document.addEventListener('scroll', desplazado, true);
    window.addEventListener('resize', cerrar);
  }

  return actualizar;
}
