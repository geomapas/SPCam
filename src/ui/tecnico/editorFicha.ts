import { FORMULARIOS } from '@/config';
import {
  bloqueVisible,
  filaVacia,
  indexar,
  opcionesDe,
  preguntaVisible,
  validar,
  type BloqueDef,
  type FilaLocal,
  type FormularioLocal,
  type GestorFormularios,
  type Indice,
  type Problema,
  type RegistroLocal,
  type Valor,
} from '@/domain/formularios';
import { puede } from '@/domain/permisos';
import { miUbicacion } from '@/domain/ubicacion';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoMas, iconoMira, iconoPapelera } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';
import { crearHoja } from '@/ui/shared/superficies';
import { crearCampo, formatearCalculado } from './camposFicha';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const claveDe = (bloque: string, filaUid: string | undefined, pregunta: string) => `${bloque}|${filaUid ?? ''}|${pregunta}`;

/** Lo que se ve de la ficha: bloques, filas y preguntas visibles. Si cambia, hay que repintar. */
function firma(ind: Indice, reg: RegistroLocal): string {
  const partes: string[] = [];
  for (const b of ind.bloques) {
    if (!bloqueVisible(ind, reg, b.codigo)) continue;
    partes.push(`#${b.codigo}`);
    for (const f of b.repetible ? (reg.filas[b.codigo] ?? []) : [undefined]) {
      for (const p of b.preguntas) if (preguntaVisible(ind, reg, p.codigo, f)) partes.push(claveDe(b.codigo, f?.uid, p.codigo));
    }
  }
  return partes.join(',');
}

export interface EditorFicha {
  /** Abre una ficha para rellenarla. */
  abrir(registro: RegistroLocal, formulario: FormularioLocal): void;
  /** Se llama al completar una ficha (para refrescar la lista). */
  alCompletar(f: () => void): void;
  /** Se llama al cerrarse la ficha (por cualquier motivo, tras pedir el guardado). */
  alCerrar(f: () => void): void;
}

/** Hoja a pantalla casi completa con la ficha. Una sola, que se reutiliza. Se autoguarda: cerrar nunca pierde lo escrito. */
export function montarEditorFicha(opts: { gestor: GestorFormularios }): EditorFicha {
  const { gestor } = opts;
  const aviso = el('button');
  aviso.hidden = true;
  let reg: RegistroLocal | null = null;
  let ind: Indice | null = null;
  let formulario: FormularioLocal | null = null;
  let ultimaFirma = '';
  let problemas: Problema[] = [];
  let mostrarErrores = false;
  let temporizador: number | null = null;
  let guardando: Promise<void> = Promise.resolve();
  let alCompletar: () => void = () => undefined;
  let alCerrarFicha: () => void = () => undefined;

  const hoja = crearHoja({
    boton: aviso,
    titulo: 'Ficha de muestreo',
    alCerrar: () => {
      void guardarYa();
      alCerrarFicha();
    },
  });
  const raiz = hoja.cuerpo.closest('.hoja');
  raiz?.classList.add('hoja-alta');
  const titulo = raiz?.querySelector<HTMLElement>('.hoja-titulo');

  const contenido = el('div', 'ficha');
  const estadoGuardado = el('span', 'nota', '');
  const botonCompletar = el('button', 'btn btn-acento', 'Completar');
  botonCompletar.type = 'button';
  const pie = el('div', 'ficha-pie');
  pie.append(estadoGuardado, botonCompletar);
  hoja.cuerpo.append(contenido, pie);

  // ── Guardado automático ──
  function marcarGuardado(texto: string): void {
    estadoGuardado.textContent = texto;
  }
  function programarGuardado(): void {
    if (!reg) return;
    marcarGuardado('Guardando…');
    if (temporizador !== null) window.clearTimeout(temporizador);
    temporizador = window.setTimeout(() => void guardarYa(), FORMULARIOS.autoguardadoMs);
  }
  function guardarYa(): Promise<void> {
    if (temporizador !== null) {
      window.clearTimeout(temporizador);
      temporizador = null;
    }
    if (!reg || !ind) return guardando;
    const r = reg;
    const i = ind;
    guardando = guardando
      .then(() => gestor.guardarRegistro(r, i))
      .then(() => {
        if (reg === r) marcarGuardado('Guardado en el dispositivo');
      })
      .catch(() => {
        mostrarAviso('No se pudo guardar la ficha en el dispositivo.', 'error');
        marcarGuardado('Sin guardar');
      });
    return guardando;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void guardarYa();
  });
  window.addEventListener('pagehide', () => void guardarYa());

  // ── Cambios del usuario ──
  function errorDe(clave: string): string | undefined {
    if (!mostrarErrores) return undefined;
    return problemas.find((p) => claveDe(p.bloque, p.filaUid, p.pregunta) === clave)?.mensaje;
  }
  function revalidar(): void {
    problemas = mostrarErrores && reg && ind ? validar(ind, reg) : [];
  }
  /** Actualiza los números calculados sin repintar (el campo que se está escribiendo conserva el foco). */
  function actualizarCalculados(): void {
    if (!reg || !ind) return;
    for (const nodo of contenido.querySelectorAll<HTMLElement>('[data-calc]')) {
      const [bloque, filaUid, pregunta] = (nodo.dataset['calc'] ?? '').split('|');
      const e = ind.preguntas.get(pregunta ?? '');
      if (!e || bloque === undefined) continue;
      const fila = filaUid ? (reg.filas[bloque] ?? []).find((f) => f.uid === filaUid) : undefined;
      nodo.textContent = formatearCalculado(fila ? fila.valores[e.pregunta.codigo] : reg.valores[e.pregunta.codigo], e.pregunta.unidad);
    }
  }
  /** Tras cualquier cambio: recalcula, repinta solo si cambió lo visible (o si se pide) y programa el guardado. */
  function cambio(repintar = false): void {
    if (!reg || !ind) return;
    gestor.recalcularFicha(reg, ind);
    revalidar();
    const nueva = firma(ind, reg);
    if (repintar || nueva !== ultimaFirma || mostrarErrores) pintar();
    else actualizarCalculados();
    programarGuardado();
  }
  function poner(b: BloqueDef, fila: FilaLocal | undefined, codigo: string, v: Valor, tecleo: boolean): void {
    if (!reg) return;
    (fila ? fila.valores : reg.valores)[codigo] = v;
    void b;
    cambio(!tecleo);
  }

  // ── Pintado ──
  function pintarUbicacion(): HTMLElement {
    const r = reg as RegistroLocal;
    const caja = el('div', 'ficha-ubicacion');
    const izq = el('div');
    izq.append(el('div', 'campo-etiqueta', 'Ubicación *'));
    const texto = ubicando
      ? 'Buscando ubicación…'
      : r.lat !== null && r.lon !== null
        ? `${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}${r.precision_m !== null ? ` · ±${Math.round(r.precision_m)} m` : ''}`
        : 'Sin ubicación';
    izq.append(el('div', 'dato-mono', texto));
    const b = el('button', 'btn btn-suave btn-mini');
    b.type = 'button';
    b.disabled = ubicando || !puede('ver_mi_ubicacion');
    b.insertAdjacentHTML('beforeend', iconoMira(14));
    b.append(el('span', undefined, r.lat === null ? 'Obtener' : 'Actualizar'));
    b.addEventListener('click', () => void ubicar());
    caja.append(izq, b);
    const e = errorDe(claveDe('', undefined, 'ubicacion'));
    const envoltorio = el('div', `ficha-campo${e ? ' con-error' : ''}`);
    envoltorio.append(caja);
    if (e) envoltorio.append(el('div', 'ficha-error', e));
    return envoltorio;
  }

  function pintarPunto(): HTMLElement {
    const r = reg as RegistroLocal;
    const caja = el('div', 'ficha-campo');
    caja.append(el('div', 'campo-etiqueta', 'Nombre del punto (opcional)'));
    const input = el('input', 'campo-texto');
    input.type = 'text';
    input.placeholder = 'p. ej. 2026-302-2';
    input.maxLength = 100;
    input.dataset['foco'] = '__punto';
    input.value = r.nombre_punto ?? '';
    input.addEventListener('input', () => {
      r.nombre_punto = input.value.trim() === '' ? null : input.value;
      programarGuardado();
    });
    caja.append(input);
    return caja;
  }

  function pintarPregunta(b: BloqueDef, fila: FilaLocal | undefined, codigo: string): HTMLElement | null {
    if (!reg || !ind) return null;
    const e = ind.preguntas.get(codigo);
    if (!e || !preguntaVisible(ind, reg, codigo, fila)) return null;
    const clave = claveDe(b.codigo, fila?.uid, codigo);
    const campo = crearCampo({
      ind,
      pregunta: e.pregunta,
      valor: fila ? fila.valores[codigo] : reg.valores[codigo],
      clave,
      error: errorDe(clave),
      alCambiar: (v, tecleo) => poner(b, fila, codigo, v, tecleo),
    });
    // Los calculados se localizan por «bloque|fila|pregunta» para actualizarlos sin repintar.
    const calc = campo.querySelector<HTMLElement>('[data-calc]');
    if (calc) calc.dataset['calc'] = clave;
    return campo;
  }

  function resumenFila(b: BloqueDef, fila: FilaLocal): string {
    if (!ind) return '';
    for (const p of b.preguntas) {
      if (p.tipo_respuesta !== 'OPCION') continue;
      const v = fila.valores[p.codigo];
      const op = opcionesDe(ind, p).find((o) => o.codigo === v);
      if (op) return op.etiqueta.split(' (')[0] ?? op.etiqueta;
    }
    return '';
  }

  function confirmarQuitarFila(b: BloqueDef, i: number): void {
    const ventana = abrirModal({
      etiqueta: b.titulo,
      titulo: `¿Quitar la fila ${i + 1}?`,
      contenido: el('p', 'nota', 'Se borrarán los datos de esa fila.'),
      botones: [
        { texto: 'Cancelar' },
        {
          texto: 'Quitar',
          clase: 'coral',
          alPulsar: () => {
            reg?.filas[b.codigo]?.splice(i, 1);
            ventana.cerrar();
            cambio(true);
          },
        },
      ],
    });
  }

  function pintarBloque(b: BloqueDef): HTMLElement | null {
    if (!reg || !ind || !bloqueVisible(ind, reg, b.codigo)) return null;
    const sec = el('section', 'ficha-bloque');
    const cab = el('div', 'seccion-cab');
    cab.append(el('h3', 'etiqueta-sec', b.titulo));
    if (b.repetible) cab.append(el('span', 'chip-mono', String((reg.filas[b.codigo] ?? []).length)));
    sec.append(cab);
    if (!b.repetible) {
      for (const p of b.preguntas) sec.append(pintarPregunta(b, undefined, p.codigo) ?? '');
      return sec;
    }
    const filas = reg.filas[b.codigo] ?? [];
    const errorBloque = errorDe(claveDe(b.codigo, undefined, ''));
    filas.forEach((fila, i) => {
      const tarjeta = el('div', 'ficha-fila');
      const cabFila = el('div', 'ficha-fila-cab');
      const rotulo = el('div', 'ficha-fila-titulo');
      rotulo.append(el('span', 'chip-mono', `Fila ${i + 1}`), el('span', 'fila-sub', resumenFila(b, fila)));
      const quitar = el('button', 'btn-icono peligro');
      quitar.type = 'button';
      quitar.title = `Quitar la fila ${i + 1}`;
      quitar.setAttribute('aria-label', quitar.title);
      quitar.innerHTML = iconoPapelera(16);
      quitar.addEventListener('click', () => confirmarQuitarFila(b, i));
      cabFila.append(rotulo, quitar);
      tarjeta.append(cabFila);
      for (const p of b.preguntas) tarjeta.append(pintarPregunta(b, fila, p.codigo) ?? '');
      sec.append(tarjeta);
    });
    if (errorBloque) sec.append(el('div', 'ficha-error', errorBloque));
    const puedeAnadir = b.max_filas === null || filas.length < b.max_filas;
    const anadir = el('button', 'btn btn-suave btn-bloque');
    anadir.type = 'button';
    anadir.disabled = !puedeAnadir;
    anadir.insertAdjacentHTML('beforeend', iconoMas(14));
    anadir.append(el('span', undefined, 'Añadir fila'));
    anadir.addEventListener('click', () => {
      if (!reg || !ind) return;
      (reg.filas[b.codigo] ??= []).push(filaVacia(ind, b));
      cambio(true);
    });
    sec.append(anadir);
    return sec;
  }

  function pintar(): void {
    if (!reg || !ind) return;
    const alto = hoja.cuerpo.scrollTop;
    const foco = (document.activeElement as HTMLElement | null)?.dataset?.['foco'];
    const seleccion = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement
      ? document.activeElement.selectionStart
      : null;
    contenido.replaceChildren(pintarUbicacion(), pintarPunto());
    for (const b of ind.bloques) {
      const s = pintarBloque(b);
      if (s) contenido.append(s);
    }
    ultimaFirma = firma(ind, reg);
    hoja.cuerpo.scrollTop = alto;
    if (foco) {
      const nuevo = contenido.querySelector<HTMLElement>(`[data-foco="${CSS.escape(foco)}"]`);
      nuevo?.focus({ preventScroll: true });
      if (nuevo instanceof HTMLInputElement && seleccion !== null && nuevo.type === 'text') nuevo.setSelectionRange(seleccion, seleccion);
    }
  }

  // ── Ubicación ──
  let ubicando = false;
  async function ubicar(): Promise<void> {
    if (!reg || ubicando) return;
    const r = reg;
    ubicando = true;
    pintar();
    try {
      const p = await miUbicacion();
      if (reg === r) {
        r.lat = p.lat;
        r.lon = p.lon;
        r.precision_m = p.acc;
        programarGuardado();
      }
    } catch (e) {
      mostrarAviso(e instanceof Error ? e.message : 'No se pudo obtener la ubicación.', 'error');
    } finally {
      ubicando = false;
      if (reg === r) {
        revalidar();
        pintar();
      }
    }
  }

  // ── Completar ──
  botonCompletar.addEventListener('click', () => {
    if (!reg || !ind) return;
    gestor.recalcularFicha(reg, ind);
    problemas = validar(ind, reg);
    mostrarErrores = true;
    if (problemas.length > 0) {
      pintar();
      const n = problemas.length;
      mostrarAviso(n === 1 ? 'Falta 1 dato por revisar.' : `Faltan ${n} datos por revisar.`, 'error');
      const primero = contenido.querySelector<HTMLElement>('.con-error');
      primero?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    reg.estado = 'COMPLETO';
    const r = reg;
    const i = ind;
    void gestor.guardarRegistro(r, i, { esEdicion: false }).then(
      () => {
        mostrarAviso('Ficha completada y guardada en el dispositivo.');
        reg = null; // evita que el cierre vuelva a guardarla como edición
        hoja.cerrar();
        alCompletar();
      },
      () => mostrarAviso('No se pudo guardar la ficha.', 'error'),
    );
  });

  return {
    alCompletar(f) {
      alCompletar = f;
    },
    alCerrar(f) {
      alCerrarFicha = f;
    },
    abrir(registro, formularioLocal) {
      reg = registro;
      formulario = formularioLocal;
      ind = indexar(formularioLocal.definicion);
      problemas = [];
      mostrarErrores = false;
      gestor.recalcularFicha(reg, ind);
      if (titulo) titulo.textContent = formulario.nombre;
      botonCompletar.hidden = false;
      marcarGuardado(registro.estado === 'COMPLETO' ? 'Completa' : 'Guardado en el dispositivo');
      pintar();
      hoja.abrir();
      if (registro.lat === null && puede('ver_mi_ubicacion')) void ubicar();
    },
  };
}
