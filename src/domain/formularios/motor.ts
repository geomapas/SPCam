import { FICHA_PRECISION_MAXIMA_M } from '@/config';
import { CALCULOS } from './calculos';
import { problemaDeValor } from './geometria';
import type {
  BloqueDef,
  CondicionDef,
  DefinicionFormulario,
  FilaLocal,
  OpcionDef,
  PreguntaDef,
  Problema,
  RegistroLocal,
  Valor,
} from './tipos';

/** Motor del formulario: condiciones, filas repetibles, cálculos y validación. Código puro, sin interfaz. */
export interface Indice {
  def: DefinicionFormulario;
  bloques: BloqueDef[];
  /** código de pregunta → su pregunta y su bloque */
  preguntas: Map<string, { pregunta: PreguntaDef; bloque: BloqueDef }>;
}

export function indexar(def: DefinicionFormulario): Indice {
  const bloques = [...def.bloques].sort((a, b) => a.orden - b.orden).map((b) => ({ ...b, preguntas: [...b.preguntas].sort((x, y) => x.orden - y.orden) }));
  const preguntas = new Map<string, { pregunta: PreguntaDef; bloque: BloqueDef }>();
  for (const b of bloques) for (const p of b.preguntas) preguntas.set(p.codigo, { pregunta: p, bloque: b });
  return { def, bloques, preguntas };
}

export const opcionesDe = (ind: Indice, p: PreguntaDef): OpcionDef[] =>
  p.catalogo ? [...(ind.def.catalogos[p.catalogo]?.opciones ?? [])].sort((a, b) => a.orden - b.orden) : [];

export function valorVacio(v: Valor | undefined): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

export const nuevoUid = (): string => globalThis.crypto.randomUUID();

/** Valor inicial de una pregunta: «NO» en los sí/no (el interruptor no tiene estado «sin contestar»), vacío en el resto. */
const valorInicial = (p: PreguntaDef): Valor => (p.tipo_respuesta === 'SI_NO' ? 'NO' : p.tipo_respuesta === 'OPCION_MULTIPLE' ? [] : null);

export function filaVacia(ind: Indice, bloque: BloqueDef): FilaLocal {
  const valores: Record<string, Valor> = {};
  for (const p of bloque.preguntas) valores[p.codigo] = valorInicial(p);
  void ind;
  return { uid: nuevoUid(), valores };
}

export function crearRegistroVacio(def: DefinicionFormulario, id: string, ahora: number): RegistroLocal {
  const ind = indexar(def);
  const valores: Record<string, Valor> = {};
  const filas: Record<string, FilaLocal[]> = {};
  for (const b of ind.bloques) {
    if (b.repetible) filas[b.codigo] = [];
    else for (const p of b.preguntas) valores[p.codigo] = valorInicial(p);
  }
  const reg: RegistroLocal = {
    id,
    id_formulario: def.id_formulario,
    version: def.version,
    nombre_punto: null,
    fecha_hora: ahora,
    lat: null,
    lon: null,
    altitud_m: null,
    precision_m: null,
    estado: 'BORRADOR',
    valores,
    filas,
    creado: ahora,
    modificado: ahora,
    pendienteNube: true,
  };
  recalcular(ind, reg);
  return reg;
}

// ───────────────────────── Condiciones ─────────────────────────
function cumple(c: CondicionDef, v: Valor | undefined): boolean {
  if (v === undefined || v === null) return false;
  if (Array.isArray(v)) return v.some((x) => c.valores.includes(x));
  return c.valores.includes(String(v));
}

/** Valor de la pregunta «padre» de una condición: de la misma fila si está en el mismo bloque repetible, o global. */
function valorPadre(ind: Indice, reg: RegistroLocal, c: CondicionDef, bloque: BloqueDef, fila?: FilaLocal): { valor: Valor | undefined; visible: boolean } {
  const padre = ind.preguntas.get(c.pregunta);
  if (!padre) return { valor: undefined, visible: false };
  if (padre.bloque.repetible) {
    if (padre.bloque.codigo !== bloque.codigo || !fila) return { valor: undefined, visible: false }; // otro bloque repetible: no soportado
    return { valor: fila.valores[padre.pregunta.codigo], visible: preguntaVisible(ind, reg, padre.pregunta.codigo, fila) };
  }
  return { valor: reg.valores[padre.pregunta.codigo], visible: preguntaVisible(ind, reg, padre.pregunta.codigo) };
}

export function bloqueVisible(ind: Indice, reg: RegistroLocal, codigo: string): boolean {
  const b = ind.bloques.find((x) => x.codigo === codigo);
  if (!b) return false;
  if (!b.condicion) return true;
  const { valor, visible } = valorPadre(ind, reg, b.condicion, b);
  return visible && cumple(b.condicion, valor);
}

/** Una pregunta se ve si su bloque se ve y se cumple su condición (y su pregunta padre, a su vez, se ve). */
export function preguntaVisible(ind: Indice, reg: RegistroLocal, codigo: string, fila?: FilaLocal, profundidad = 0): boolean {
  if (profundidad > 10) return false;
  const e = ind.preguntas.get(codigo);
  if (!e) return false;
  if (!bloqueVisible(ind, reg, e.bloque.codigo)) return false;
  const c = e.pregunta.condicion;
  if (!c) return true;
  const { valor, visible } = valorPadre(ind, reg, c, e.bloque, fila);
  return visible && cumple(c, valor);
}

// ───────────────────────── Cálculos y filas mínimas ─────────────────────────
/** Recalcula las preguntas CALCULADO y asegura el mínimo de filas de los bloques repetibles visibles. Modifica `reg`. */
export function recalcular(ind: Indice, reg: RegistroLocal): void {
  for (const b of ind.bloques) {
    if (!b.repetible) continue;
    const filas = (reg.filas[b.codigo] ??= []);
    const min = b.min_filas ?? 0;
    if (bloqueVisible(ind, reg, b.codigo)) while (filas.length < min) filas.push(filaVacia(ind, b));
  }
  const contexto = (fila?: FilaLocal) => ({ reg, fila, bloqueVisible: (c: string) => bloqueVisible(ind, reg, c) });
  for (const b of ind.bloques) {
    for (const p of b.preguntas) {
      if (p.tipo_respuesta !== 'CALCULADO' || !p.calculo) continue;
      const f = CALCULOS[p.calculo];
      if (!f) continue;
      if (b.repetible) for (const fila of reg.filas[b.codigo] ?? []) fila.valores[p.codigo] = f(contexto(fila));
      else reg.valores[p.codigo] = f(contexto());
    }
  }
}

// ───────────────────────── Validación ─────────────────────────
const sinValor = (p: PreguntaDef, v: Valor | undefined) => (p.tipo_respuesta === 'SI_NO' ? v !== 'SI' && v !== 'NO' : valorVacio(v));

function problemasDe(p: PreguntaDef, v: Valor | undefined, base: Omit<Problema, 'pregunta' | 'mensaje'>): Problema[] {
  const t = p.tipo_respuesta;
  if (t === 'CALCULADO' || t === 'FOTO') return []; // las fotos se comprueban aparte
  const algo = (mensaje: string): Problema[] => [{ ...base, pregunta: p.codigo, mensaje }];
  if (sinValor(p, v)) return p.obligatoria ? algo('Obligatorio') : [];
  if (t === 'GEOMETRIA') {
    const mal = problemaDeValor(v);
    return mal ? algo(mal) : [];
  }
  if (t === 'NUMERO_ENTERO' || t === 'NUMERO_DECIMAL') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return algo('Debe ser un número');
    if (t === 'NUMERO_ENTERO' && !Number.isInteger(v)) return algo('Debe ser un número entero');
    if (p.valor_min !== null && v < p.valor_min) return algo(`Mínimo ${p.valor_min}`);
    if (p.valor_max !== null && v > p.valor_max) return algo(`Máximo ${p.valor_max}`);
  }
  return [];
}

/** Lo que falta o está mal para poder marcar la ficha como COMPLETA. Solo cuenta lo que está visible. */
export function validar(ind: Indice, reg: RegistroLocal): Problema[] {
  const salida: Problema[] = [];
  if (reg.lat === null || reg.lon === null) salida.push({ bloque: '', pregunta: 'ubicacion', mensaje: 'Falta la ubicación' });
  else if (reg.precision_m !== null && reg.precision_m > FICHA_PRECISION_MAXIMA_M)
    salida.push({ bloque: '', pregunta: 'ubicacion', mensaje: `La ubicación es poco precisa (±${Math.round(reg.precision_m)} m): hace falta ±${FICHA_PRECISION_MAXIMA_M} m o menos. Pulsa «Actualizar» en Coordenadas, o espera a tener mejor señal GPS.` });
  for (const b of ind.bloques) {
    if (!bloqueVisible(ind, reg, b.codigo)) continue;
    if (!b.repetible) {
      for (const p of b.preguntas) {
        if (!preguntaVisible(ind, reg, p.codigo)) continue;
        salida.push(...problemasDe(p, reg.valores[p.codigo], { bloque: b.codigo }));
        // Un grupo activado (pregunta de opción múltiple que depende de otra) exige marcar al menos una opción.
        if (p.tipo_respuesta === 'OPCION_MULTIPLE' && p.condicion && valorVacio(reg.valores[p.codigo])) {
          salida.push({ bloque: b.codigo, pregunta: p.codigo, mensaje: 'Marca al menos una especie' });
        }
      }
      continue;
    }
    const filas = reg.filas[b.codigo] ?? [];
    if (filas.length < (b.min_filas ?? 0)) {
      salida.push({ bloque: b.codigo, pregunta: '', mensaje: `Añade al menos ${b.min_filas} fila(s)` });
    }
    filas.forEach((fila, i) => {
      for (const p of b.preguntas) {
        if (preguntaVisible(ind, reg, p.codigo, fila)) {
          salida.push(...problemasDe(p, fila.valores[p.codigo], { bloque: b.codigo, fila: i, filaUid: fila.uid }));
        }
      }
    });
  }
  return salida;
}

/** Identificador legible del control: su nombre de punto (ver nombres.ts); en fichas antiguas sin nombre, fecha + 4 caracteres del id (20261210-3F9A). */
export function idControl(reg: Pick<RegistroLocal, 'id' | 'creado'> & { nombre_punto?: string | null }): string {
  if (reg.nombre_punto) return reg.nombre_punto;
  const d = new Date(reg.creado);
  const dos = (n: number) => String(n).padStart(2, '0');
  const fecha = `${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}`;
  return `${fecha}-${reg.id.replace(/-/g, '').slice(0, 4).toUpperCase()}`;
}
