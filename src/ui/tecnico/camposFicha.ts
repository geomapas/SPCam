import { opcionesDe, type Indice, type PreguntaDef, type Valor } from '@/domain/formularios';
import { iconoCheck, iconoInfo } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';

/** Campos de una ficha de muestreo: un componente por tipo de respuesta (ver DISENO.md, «Formularios de campaña»). */
const MAX_CAPSULAS = 5;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const NUMERO = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 4 });
export function formatearCalculado(v: Valor | undefined, unidad: string | null): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return unidad ? `${NUMERO.format(v)} ${unidad}` : NUMERO.format(v);
}

export interface OpcionesCampo {
  ind: Indice;
  pregunta: PreguntaDef;
  valor: Valor | undefined;
  /** Identifica el campo (bloque|fila|pregunta): sirve para devolverle el foco y para actualizar los calculados. */
  clave: string;
  error?: string;
  /** `tecleo` = el usuario está escribiendo: no hace falta repintar si no cambia lo que se ve. */
  alCambiar(v: Valor, tecleo: boolean): void;
}

/** Observaciones y notas largas van en un área de texto; el resto del texto, en una línea. */
const esTextoLargo = (p: PreguntaDef) => p.codigo.startsWith('observaciones');

function etiqueta(p: PreguntaDef): string {
  return `${p.texto}${p.obligatoria ? ' *' : ''}${p.unidad && p.tipo_respuesta !== 'CALCULADO' ? ` (${p.unidad})` : ''}`;
}

function entrada(o: OpcionesCampo, p: PreguntaDef): HTMLElement {
  const numerica = p.tipo_respuesta === 'NUMERO_ENTERO' || p.tipo_respuesta === 'NUMERO_DECIMAL';
  const largo = p.tipo_respuesta === 'TEXTO' && esTextoLargo(p);
  const campo = largo ? el('textarea', 'campo-texto') : el('input', 'campo-texto');
  campo.dataset['foco'] = o.clave;
  campo.setAttribute('aria-label', p.texto);
  if (campo instanceof HTMLTextAreaElement) campo.rows = 3;
  else if (p.tipo_respuesta === 'FECHA_HORA') campo.type = 'datetime-local';
  else {
    campo.type = 'text';
    if (numerica) {
      campo.inputMode = p.tipo_respuesta === 'NUMERO_ENTERO' ? 'numeric' : 'decimal';
      campo.autocomplete = 'off';
    }
  }
  const v = o.valor;
  campo.value = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : typeof v === 'string' ? v : '';
  campo.addEventListener('input', () => {
    if (numerica) {
      const permitido = p.tipo_respuesta === 'NUMERO_ENTERO' ? /[^0-9-]/g : /[^0-9.,-]/g;
      const limpio = campo.value.replace(permitido, '');
      if (limpio !== campo.value) campo.value = limpio;
      const n = limpio === '' ? null : Number(limpio.replace(',', '.'));
      o.alCambiar(n === null ? null : Number.isNaN(n) ? Number.NaN : n, true);
    } else {
      o.alCambiar(campo.value === '' ? null : campo.value, true);
    }
  });
  return campo;
}

function siNo(o: OpcionesCampo): HTMLElement {
  const fila = el('label', 'casilla-fila');
  const texto = el('span', undefined, o.valor === 'SI' ? 'Sí' : 'No');
  const caja = el('span', 'interruptor');
  const input = el('input');
  input.type = 'checkbox';
  input.checked = o.valor === 'SI';
  input.dataset['foco'] = o.clave;
  input.setAttribute('aria-label', o.pregunta.texto);
  input.addEventListener('change', () => o.alCambiar(input.checked ? 'SI' : 'NO', false));
  caja.append(input, el('span', 'interruptor-pista'));
  fila.append(texto, caja);
  return fila;
}

function capsulas(o: OpcionesCampo): HTMLElement {
  const caja = el('div', 'opciones');
  caja.setAttribute('role', 'group');
  caja.setAttribute('aria-label', o.pregunta.texto);
  for (const op of opcionesDe(o.ind, o.pregunta)) {
    const b = el('button', 'opcion-cap', op.etiqueta);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(o.valor === op.codigo));
    b.addEventListener('click', () => o.alCambiar(o.valor === op.codigo && !o.pregunta.obligatoria ? null : op.codigo, false));
    caja.append(b);
  }
  return caja;
}

/** Más de cinco opciones: un botón que abre una ventana con la lista completa (las etiquetas llevan pistas largas). */
function selector(o: OpcionesCampo): HTMLElement {
  const opciones = opcionesDe(o.ind, o.pregunta);
  const actual = opciones.find((x) => x.codigo === o.valor);
  const b = el('button', 'selector-btn');
  b.type = 'button';
  b.dataset['foco'] = o.clave;
  b.append(el('span', actual ? undefined : 'suave', actual ? actual.etiqueta : 'Elegir…'));
  b.addEventListener('click', () => {
    const lista = el('div', 'lista-div');
    let ventana: { cerrar: () => void } | null = null;
    const elegir = (codigo: string | null) => {
      ventana?.cerrar();
      o.alCambiar(codigo, false);
    };
    for (const op of opciones) {
      const f = el('button', 'fila opcion-fila');
      f.type = 'button';
      f.setAttribute('aria-pressed', String(o.valor === op.codigo));
      f.append(el('span', 'fila-texto', op.etiqueta));
      if (o.valor === op.codigo) f.insertAdjacentHTML('beforeend', `<span class="icono-acento">${iconoCheck(16)}</span>`);
      f.addEventListener('click', () => elegir(op.codigo));
      lista.append(f);
    }
    if (actual && !o.pregunta.obligatoria) {
      const q = el('button', 'fila opcion-fila peligro-texto', 'Quitar la respuesta');
      q.type = 'button';
      q.addEventListener('click', () => elegir(null));
      lista.append(q);
    }
    ventana = abrirModal({ etiqueta: 'Elegir', titulo: o.pregunta.texto, contenido: lista });
  });
  return b;
}

/** Selección múltiple: filas con casilla. Una opción «excluyente» (p. ej. «Ninguna») desmarca las demás, y al revés. */
function multiple(o: OpcionesCampo): HTMLElement {
  const opciones = opcionesDe(o.ind, o.pregunta);
  const marcadas = new Set(Array.isArray(o.valor) ? o.valor : []);
  const caja = el('div', 'lista-div');
  caja.setAttribute('role', 'group');
  caja.setAttribute('aria-label', o.pregunta.texto);
  for (const op of opciones) {
    const fila = el('label', 'casilla-fila');
    const input = el('input', 'casilla');
    input.type = 'checkbox';
    input.checked = marcadas.has(op.codigo);
    input.addEventListener('change', () => {
      const nuevas = new Set(marcadas);
      if (input.checked) {
        if (op.excluyente) nuevas.clear();
        else for (const otra of opciones) if (otra.excluyente) nuevas.delete(otra.codigo);
        nuevas.add(op.codigo);
      } else nuevas.delete(op.codigo);
      o.alCambiar(opciones.filter((x) => nuevas.has(x.codigo)).map((x) => x.codigo), false);
    });
    fila.append(input, el('span', undefined, op.etiqueta));
    caja.append(fila);
  }
  return caja;
}

function nota(texto: string): HTMLElement {
  const n = el('div', 'ficha-pendiente');
  n.insertAdjacentHTML('beforeend', `<span aria-hidden="true">${iconoInfo(14)}</span>`);
  n.append(el('span', undefined, texto));
  return n;
}

/** Un campo de la ficha: etiqueta + control según el tipo + ayuda y error. */
export function crearCampo(o: OpcionesCampo): HTMLElement {
  const p = o.pregunta;
  const caja = el('div', `ficha-campo${o.error ? ' con-error' : ''}`);
  caja.dataset['clave'] = o.clave;
  caja.append(el('div', 'campo-etiqueta', etiqueta(p)));
  if (p.ayuda) caja.append(el('div', 'nota', p.ayuda));

  switch (p.tipo_respuesta) {
    case 'TEXTO':
    case 'NUMERO_ENTERO':
    case 'NUMERO_DECIMAL':
    case 'FECHA_HORA':
      caja.append(entrada(o, p));
      break;
    case 'SI_NO':
      caja.append(siNo(o));
      break;
    case 'OPCION':
      caja.append(opcionesDe(o.ind, p).length <= MAX_CAPSULAS ? capsulas(o) : selector(o));
      break;
    case 'OPCION_MULTIPLE':
      caja.append(multiple(o));
      break;
    case 'CALCULADO': {
      const c = el('div', 'ficha-calc');
      const v = el('span', 'dato-mono', formatearCalculado(o.valor, p.unidad));
      v.dataset['calc'] = o.clave;
      c.append(el('span', 'nota', 'Calculado'), v);
      caja.append(c);
      break;
    }
    case 'FOTO':
      caja.append(nota('La cámara llega en el siguiente paso (3b-2).'));
      break;
    case 'GEOMETRIA':
      caja.append(nota('Dibujar el área en el mapa llega en el paso 3c.'));
      break;
  }
  if (o.error) caja.append(el('div', 'ficha-error', o.error));
  return caja;
}
