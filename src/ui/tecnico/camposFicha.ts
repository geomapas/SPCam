import { opcionesDe, textoAPoligono, type Indice, type PreguntaDef, type Valor } from '@/domain/formularios';
import { areaM2, textoArea } from '@/domain/medicion';
import { FOTOS } from '@/config';
import type { FotoLocal } from '@/domain/formularios';
import { iconoCamara, iconoCheck, iconoImagen, iconoInfo, iconoPapelera, iconoPoligono } from '@/ui/shared/iconos';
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
  /** El título de la sección ya dice lo que es el campo (p. ej. el bloque «Fotos»): no se repite la etiqueta. */
  sinEtiqueta?: boolean;
  /** `tecleo` = el usuario está escribiendo: no hace falta repintar si no cambia lo que se ve. */
  alCambiar(v: Valor, tecleo: boolean): void;
  /** Solo en preguntas FOTO: las fotos de esta pregunta (y fila) y cómo añadirlas o quitarlas. */
  fotos?: {
    lista: FotoLocal[];
    /** Total de fotos de la ficha (el máximo es por ficha, no por pregunta). */
    total: number;
    /** Fotos que se están preparando (sello, compresión): se pintan como celdas «Procesando…». */
    pendientes?: number;
    urlDe(f: FotoLocal): string;
    /** Fotos de la galería (sin sello). Sin esto (web del gestor) solo se pueden quitar fotos. */
    anadir?(archivos: File[]): Promise<void>;
    /** Abre la cámara de la app (foto con sello). */
    hacerFoto?(): Promise<void>;
    quitar(f: FotoLocal): void;
  };
  /** Solo en preguntas GEOMETRIA: abrir el dibujo en el mapa y quitar el área dibujada. */
  area?: {
    dibujar(): void;
    quitar(): void;
  };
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

/** Selección múltiple en una sola línea de cápsulas (se marcan y desmarcan varias). Misma lógica que `multiple`. */
function capsulasMultiples(o: OpcionesCampo): HTMLElement {
  const opciones = opcionesDe(o.ind, o.pregunta);
  const marcadas = new Set(Array.isArray(o.valor) ? o.valor : []);
  const caja = el('div', 'opciones opciones-linea');
  caja.setAttribute('role', 'group');
  caja.setAttribute('aria-label', o.pregunta.texto);
  for (const op of opciones) {
    const b = el('button', 'opcion-cap', op.etiqueta);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(marcadas.has(op.codigo)));
    b.addEventListener('click', () => {
      const nuevas = new Set(marcadas);
      if (nuevas.has(op.codigo)) nuevas.delete(op.codigo);
      else {
        if (op.excluyente) nuevas.clear();
        else for (const otra of opciones) if (otra.excluyente) nuevas.delete(otra.codigo);
        nuevas.add(op.codigo);
      }
      o.alCambiar(opciones.filter((x) => nuevas.has(x.codigo)).map((x) => x.codigo), false);
    });
    caja.append(b);
  }
  return caja;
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
/** Miniaturas de las fotos de la pregunta + «Hacer foto» (cámara) y «Galería». Se comprimen y se guardan en el dispositivo. */
function campoFotos(o: OpcionesCampo): HTMLElement {
  const caja = el('div', 'fotos');
  const f = o.fotos;
  if (!f) return caja;
  const pendientes = f.pendientes ?? 0;
  if (f.lista.length > 0 || pendientes > 0) {
    const rejilla = el('div', 'fotos-rejilla');
    for (const foto of f.lista) {
      const celda = el('div', 'foto-celda');
      const ver = el('button', 'foto-mini');
      ver.type = 'button';
      ver.setAttribute('aria-label', 'Ver la foto');
      const img = el('img');
      img.src = f.urlDe(foto);
      img.alt = '';
      ver.append(img);
      ver.addEventListener('click', () => {
        const grande = el('img', 'foto-grande');
        grande.src = f.urlDe(foto);
        grande.alt = 'Foto de la ficha';
        abrirModal({ etiqueta: o.pregunta.texto, titulo: 'Foto', contenido: grande });
      });
      const quitar = el('button', 'btn-icono peligro foto-quitar');
      quitar.type = 'button';
      quitar.title = 'Quitar la foto';
      quitar.setAttribute('aria-label', 'Quitar la foto');
      quitar.innerHTML = iconoPapelera(14);
      quitar.addEventListener('click', () => {
        const v = abrirModal({
          etiqueta: o.pregunta.texto,
          titulo: '¿Quitar la foto?',
          contenido: el('p', 'nota', f.anadir ? 'Se borrará del dispositivo.' : 'Se quitará de la ficha al guardar los cambios.'),
          botones: [
            { texto: 'Cancelar' },
            {
              texto: 'Quitar',
              clase: 'coral',
              alPulsar: () => {
                v.cerrar();
                f.quitar(foto);
              },
            },
          ],
        });
      });
      celda.append(ver, quitar);
      rejilla.append(celda);
    }
    for (let i = 0; i < pendientes; i++) {
      const celda = el('div', 'foto-celda foto-procesando', 'Procesando…');
      celda.setAttribute('role', 'status');
      rejilla.append(celda);
    }
    caja.append(rejilla);
  }
  if (!f.anadir || !f.hacerFoto) return caja; // web del gestor: solo ver y quitar
  const anadir = f.anadir;
  const hacerFoto = f.hacerFoto;
  const llena = f.total >= FOTOS.maxPorRegistro;
  const acciones = el('div', 'fotos-acciones');
  const bCam = el('button', 'btn btn-verde');
  bCam.type = 'button';
  bCam.disabled = llena;
  bCam.insertAdjacentHTML('beforeend', iconoCamara(20));
  bCam.append(el('span', undefined, 'Hacer foto'));
  bCam.addEventListener('click', () => {
    bCam.disabled = true;
    void hacerFoto();
  });
  const bGal = el('button', 'btn btn-verde');
  bGal.type = 'button';
  bGal.disabled = llena;
  bGal.insertAdjacentHTML('beforeend', iconoImagen(20));
  bGal.append(el('span', undefined, 'Galería'));
  const iGal = el('input');
  iGal.type = 'file';
  iGal.accept = 'image/*';
  iGal.multiple = true;
  iGal.hidden = true;
  iGal.addEventListener('change', () => {
    const archivos = [...(iGal.files ?? [])];
    iGal.value = '';
    if (archivos.length === 0) return;
    bGal.disabled = true;
    void anadir(archivos);
  });
  bGal.addEventListener('click', () => iGal.click());
  acciones.append(bCam, bGal, iGal);
  caja.append(acciones);
  if (llena) caja.append(nota(`Máximo ${FOTOS.maxPorRegistro} fotos por ficha.`));
  return caja;
}

/** Área dibujada en el mapa: sin dibujar, un botón; dibujada, su superficie y los botones Editar y Quitar. */
function campoArea(o: OpcionesCampo): HTMLElement {
  const caja = el('div', 'area');
  const a = o.area;
  if (!a) return caja;
  const vertices = textoAPoligono(o.valor);
  const boton = (texto: string, icono: string, clase: string, alPulsar: () => void): HTMLButtonElement => {
    const b = el('button', `btn ${clase}`);
    b.type = 'button';
    b.insertAdjacentHTML('beforeend', icono);
    b.append(el('span', undefined, texto));
    b.addEventListener('click', alPulsar);
    return b;
  };
  if (!vertices) {
    const acciones = el('div', 'area-acciones');
    acciones.append(boton('Dibujar el área en el mapa', iconoPoligono(20), 'btn-verde', a.dibujar));
    caja.append(acciones);
    return caja;
  }
  const resumen = el('div', 'area-resumen');
  resumen.insertAdjacentHTML('beforeend', `<span class="icono-acento" aria-hidden="true">${iconoPoligono(18)}</span>`);
  resumen.append(
    el('span', 'dato-mono', textoArea(areaM2(vertices))),
    el('span', 'nota', `${vertices.length} puntos`),
  );
  const acciones = el('div', 'area-acciones');
  acciones.append(
    boton('Editar', iconoPoligono(18), 'btn-verde', a.dibujar),
    boton('Quitar', iconoPapelera(18), 'btn-coral btn-quitar-area', () => {
      const v = abrirModal({
        etiqueta: o.pregunta.texto,
        titulo: '¿Quitar el área?',
        contenido: el('p', 'nota', 'Se borrará el polígono dibujado.'),
        botones: [
          { texto: 'Cancelar' },
          {
            texto: 'Quitar',
            clase: 'coral',
            alPulsar: () => {
              v.cerrar();
              a.quitar();
            },
          },
        ],
      });
    }),
  );
  caja.append(resumen, acciones);
  return caja;
}

export function crearCampo(o: OpcionesCampo): HTMLElement {
  const p = o.pregunta;
  const caja = el('div', `ficha-campo${o.error ? ' con-error' : ''}`);
  caja.dataset['clave'] = o.clave;
  if (!o.sinEtiqueta) caja.append(el('div', 'campo-etiqueta', etiqueta(p)));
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
      caja.append(
        p.presentacion === 'DESPLEGABLE' || (p.presentacion !== 'CAPSULAS' && opcionesDe(o.ind, p).length > MAX_CAPSULAS) ? selector(o) : capsulas(o),
      );
      break;
    case 'OPCION_MULTIPLE':
      caja.append(p.presentacion === 'CAPSULAS' ? capsulasMultiples(o) : multiple(o));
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
      caja.append(campoFotos(o));
      break;
    case 'GEOMETRIA':
      caja.append(campoArea(o));
      break;
  }
  if (o.error) caja.append(el('div', 'ficha-error', o.error));
  return caja;
}
