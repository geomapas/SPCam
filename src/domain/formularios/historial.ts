import type { DetalleNube, FotoNube } from '@/data/api/lecturaApi';
import { describirRespuestas, type RespuestaNube } from './detalle';
import type { DefinicionFormulario } from './tipos';

/**
 * Histórico de un registro (solo el gestor): cada entrada trae cómo estaba el registro ANTES del cambio. Aquí se convierte
 * esa instantánea en un detalle que se puede mostrar y se calcula, con las etiquetas del formulario, qué cambió.
 */

export interface Instantanea {
  id_formulario: string;
  version: number;
  nombre_punto?: string | null;
  tecnico_email: string;
  fecha_hora: string;
  lat?: number | null;
  lon?: number | null;
  altitud_m?: number | null;
  precision_m?: number | null;
  estado: string;
  respuestas?: Array<Partial<RespuestaNube> & { pregunta: string }>;
  fotos?: Array<Partial<FotoNube> & { id: string }>;
}

export interface EntradaHistorial {
  n: number;
  accion: 'EDITADO' | 'BORRADO' | 'VALIDADO' | 'REABIERTO' | 'RESTAURADO';
  usuario: string;
  en: string;
  detalle: string | null;
  instantanea: Instantanea | null;
}

/** SQL guarda las fechas en UTC sin «Z»: se la ponemos para que el navegador las lea como UTC. */
const utc = (t: string | null | undefined): string | null => (typeof t === 'string' ? (/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`) : null);

export const TEXTO_ACCION: Record<EntradaHistorial['accion'], string> = {
  EDITADO: 'Editada',
  BORRADO: 'Borrada',
  VALIDADO: 'Validada',
  REABIERTO: 'Reabierta',
  RESTAURADO: 'Restaurada a una versión anterior',
};

/** La instantánea como un detalle completo (el mismo que se ve en la ficha), para enseñar «cómo estaba». */
export function detalleDesdeInstantanea(id: string, i: Instantanea, en: string, def: DefinicionFormulario | null, tecnicoNombre?: string): DetalleNube {
  return {
    registro: {
      id,
      id_formulario: i.id_formulario,
      version: i.version,
      nombre_punto: i.nombre_punto ?? null,
      tecnico_email: i.tecnico_email,
      tecnico_nombre: tecnicoNombre ?? i.tecnico_email,
      fecha_hora: utc(i.fecha_hora) ?? en,
      lat: i.lat ?? null,
      lon: i.lon ?? null,
      altitud_m: i.altitud_m ?? null,
      precision_m: i.precision_m ?? null,
      estado: i.estado as DetalleNube['registro']['estado'],
      enviado_en: null,
      modificado_en: en,
    },
    respuestas: (i.respuestas ?? []).map((r) => ({
      pregunta: r.pregunta,
      fila: r.fila ?? null,
      valor_opcion: r.valor_opcion ?? null,
      valor_numero: r.valor_numero ?? null,
      valor_texto: r.valor_texto ?? null,
      valor_fecha: utc(r.valor_fecha),
    })),
    fotos: (i.fotos ?? []).map((f) => ({
      id: f.id,
      pregunta: f.pregunta ?? null,
      fila: f.fila ?? null,
      fecha_hora: utc(f.fecha_hora),
      lat: f.lat ?? null,
      lon: f.lon ?? null,
      orientacion_grados: f.orientacion_grados ?? null,
      numero: f.numero ?? null,
    })),
    definicion: def,
  };
}

const NOMBRE_ESTADO: Record<string, string> = { BORRADOR: 'Borrador', COMPLETO: 'Completa', VALIDADO: 'Validada' };

/** Valores legibles por «bloque · fila · campo», con su etiqueta. */
function mapaDeValores(d: DetalleNube): Map<string, { etiqueta: string; valor: string }> {
  const m = new Map<string, { etiqueta: string; valor: string }>();
  if (!d.definicion) return m;
  for (const b of describirRespuestas(d.definicion, d.respuestas)) {
    for (const f of b.filas) {
      const donde = f.numero === null ? '' : b.codigo === 'ESPECIES_LANGOSTA' ? `Especie ${f.numero} · ` : `${b.titulo} ${f.numero} · `;
      for (const c of f.campos) m.set(`${b.codigo}|${f.numero ?? 0}|${c.codigo}`, { etiqueta: `${donde}${c.texto}`, valor: c.valor });
    }
  }
  return m;
}

const recorta = (t: string): string => (t.length > 60 ? `${t.slice(0, 57)}…` : t);

/** Qué cambió de `antes` a `despues`, en frases cortas para el gestor (máx. `max`). */
export function resumirCambios(antes: DetalleNube, despues: DetalleNube, max = 8): string[] {
  const lineas: string[] = [];
  const a = antes.registro;
  const b = despues.registro;
  if (a.estado !== b.estado) lineas.push(`Estado: ${NOMBRE_ESTADO[a.estado] ?? a.estado} → ${NOMBRE_ESTADO[b.estado] ?? b.estado}`);
  if (a.lat !== b.lat || a.lon !== b.lon) lineas.push('Posición del punto cambiada');
  if (a.fecha_hora !== b.fecha_hora) lineas.push(`Fecha y hora: ${new Date(a.fecha_hora).toLocaleString('es-ES')} → ${new Date(b.fecha_hora).toLocaleString('es-ES')}`);
  const va = mapaDeValores(antes);
  const vb = mapaDeValores(despues);
  for (const [k, x] of va) {
    const y = vb.get(k);
    if (!y) lineas.push(`${x.etiqueta}: «${recorta(x.valor)}» quitado`);
    else if (y.valor !== x.valor) lineas.push(`${x.etiqueta}: «${recorta(x.valor)}» → «${recorta(y.valor)}»`);
  }
  for (const [k, y] of vb) if (!va.has(k)) lineas.push(`${y.etiqueta}: «${recorta(y.valor)}» añadido`);
  const fa = new Set(antes.fotos.map((f) => f.id));
  const fb = new Set(despues.fotos.map((f) => f.id));
  const quitadas = [...fa].filter((i) => !fb.has(i)).length;
  const nuevas = [...fb].filter((i) => !fa.has(i)).length;
  if (quitadas) lineas.push(`${quitadas === 1 ? 'Foto quitada' : `${quitadas} fotos quitadas`}`);
  if (nuevas) lineas.push(`${nuevas === 1 ? 'Foto añadida' : `${nuevas} fotos añadidas`}`);
  if (lineas.length > max) return [...lineas.slice(0, max), `y ${lineas.length - max} cambios más`];
  return lineas;
}
