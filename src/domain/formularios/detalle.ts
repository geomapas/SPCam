import { areaM2, textoArea, type Vertice } from '@/domain/medicion';
import { textoAPoligono } from './geometria';
import type { BloqueDef, DefinicionFormulario, PreguntaDef, TipoRespuesta } from './tipos';

/**
 * Lectura de un registro guardado en la nube: convierte las respuestas (códigos) en lo que se muestra al gestor,
 * usando la definición de la versión con la que se hizo (etiquetas de preguntas y de opciones).
 */

/** Una respuesta tal como la entrega la API (una columna de valor por respuesta). */
export interface RespuestaNube {
  pregunta: string;
  fila: number | null;
  valor_opcion: string | null;
  valor_numero: number | null;
  valor_texto: string | null;
  valor_fecha: string | null;
}

export interface CampoDetalle {
  codigo: string;
  texto: string;
  tipo: TipoRespuesta;
  /** Valor ya listo para mostrar (etiquetas en vez de códigos, unidad incluida). */
  valor: string;
  /** Solo en GEOMETRIA: los vértices del polígono, para dibujarlo en el mapa. */
  poligono?: Vertice[];
  /** Solo en OPCION_MULTIPLE: cada opción marcada, por separado. */
  items?: string[];
}

export interface FilaDetalle {
  /** 1, 2, 3… en un bloque repetible; null en uno normal. */
  numero: number | null;
  campos: CampoDetalle[];
}

export interface BloqueDetalle {
  codigo: string;
  titulo: string;
  repetible: boolean;
  filas: FilaDetalle[];
}

const numero = (n: number): string => n.toLocaleString('es-ES', { maximumFractionDigits: 4 });

function valorLegible(p: PreguntaDef, def: DefinicionFormulario, rs: RespuestaNube[]): { valor: string; poligono?: Vertice[]; items?: string[] } | null {
  const etiqueta = (codigo: string): string => def.catalogos[p.catalogo ?? '']?.opciones.find((o) => o.codigo === codigo)?.etiqueta ?? codigo;
  switch (p.tipo_respuesta) {
    case 'OPCION': {
      const c = rs.find((r) => r.valor_opcion !== null)?.valor_opcion;
      return c ? { valor: etiqueta(c) } : null;
    }
    case 'OPCION_MULTIPLE': {
      const lista = rs.map((r) => r.valor_opcion).filter((c): c is string => c !== null);
      return lista.length ? { valor: lista.map(etiqueta).join(', '), items: lista.map(etiqueta) } : null;
    }
    case 'SI_NO': {
      const c = rs.find((r) => r.valor_opcion !== null)?.valor_opcion;
      return c ? { valor: c === 'SI' ? 'Sí' : 'No' } : null;
    }
    case 'NUMERO_ENTERO':
    case 'NUMERO_DECIMAL':
    case 'CALCULADO': {
      const n = rs.find((r) => r.valor_numero !== null)?.valor_numero;
      return n === undefined || n === null ? null : { valor: `${numero(n)}${p.unidad ? ` ${p.unidad}` : ''}` };
    }
    case 'TEXTO': {
      const t = rs.find((r) => r.valor_texto)?.valor_texto;
      return t ? { valor: t } : null;
    }
    case 'FECHA_HORA': {
      const f = rs.find((r) => r.valor_fecha)?.valor_fecha;
      return f ? { valor: new Date(f).toLocaleString('es-ES') } : null;
    }
    case 'GEOMETRIA': {
      const v = textoAPoligono(rs.find((r) => r.valor_texto)?.valor_texto);
      return v ? { valor: `${textoArea(areaM2(v))} · ${v.length} puntos`, poligono: v } : null;
    }
    case 'FOTO':
      return null; // las fotos van aparte (no son respuestas)
  }
}

function camposDe(b: BloqueDef, def: DefinicionFormulario, rs: RespuestaNube[], fila: number | null): CampoDetalle[] {
  const campos: CampoDetalle[] = [];
  for (const p of b.preguntas) {
    const delCampo = rs.filter((r) => r.pregunta === p.codigo && (fila === null ? r.fila === null : r.fila === fila));
    const v = valorLegible(p, def, delCampo);
    if (v) campos.push({ codigo: p.codigo, texto: p.texto, tipo: p.tipo_respuesta, ...v });
  }
  return campos;
}

/** Los bloques del formulario, en orden, con solo lo que se contestó. Un bloque sin ninguna respuesta no aparece. */
export function describirRespuestas(def: DefinicionFormulario, respuestas: RespuestaNube[]): BloqueDetalle[] {
  const salida: BloqueDetalle[] = [];
  for (const b of [...def.bloques].sort((x, y) => x.orden - y.orden)) {
    const preguntas = new Set(b.preguntas.map((p) => p.codigo));
    const suyas = respuestas.filter((r) => preguntas.has(r.pregunta));
    const filas: FilaDetalle[] = [];
    if (b.repetible) {
      const numeros = [...new Set(suyas.map((r) => r.fila).filter((n): n is number => n !== null))].sort((x, y) => x - y);
      for (const n of numeros) {
        const campos = camposDe(b, def, suyas, n);
        if (campos.length) filas.push({ numero: n, campos });
      }
    } else {
      const campos = camposDe(b, def, suyas, null);
      if (campos.length) filas.push({ numero: null, campos });
    }
    if (filas.length) salida.push({ codigo: b.codigo, titulo: b.titulo, repetible: b.repetible, filas });
  }
  return salida;
}

/**
 * Nombre con el que se identifica un registro: su nombre de punto si lo tiene o, si no, el identificador automático
 * (fecha y 4 caracteres del id, p. ej. 20261211-3F9A; el mismo formato que usa la app del técnico).
 */
export function etiquetaRegistro(r: { id: string; fecha_hora: string; nombre_punto: string | null }): string {
  if (r.nombre_punto) return r.nombre_punto;
  const d = new Date(r.fecha_hora);
  const dos = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}-${r.id.replace(/-/g, '').slice(0, 4).toUpperCase()}`;
}

/** Una especie observada, para la minitabla de la pestaña Datos. */
export interface FilaEspecie {
  grupo: string;
  especie: string;
  estadio: string;
  individuos: string;
  densidad: string;
}

/**
 * Las especies observadas en un registro: las de saltamontes/langosta (con estadio, individuos y densidad) y las de los demás
 * grupos (solo se marca que están: sin cifras, van con «—»).
 */
export function especiesObservadas(bloques: BloqueDetalle[]): FilaEspecie[] {
  const filas: FilaEspecie[] = [];
  const valor = (campos: CampoDetalle[], codigo: string): string => campos.find((c) => c.codigo === codigo)?.valor ?? '—';
  for (const b of bloques) {
    if (b.codigo === 'ESPECIES_LANGOSTA') {
      for (const f of b.filas) {
        filas.push({
          grupo: 'Saltamontes',
          especie: valor(f.campos, 'especie'),
          estadio: valor(f.campos, 'estadio'),
          individuos: valor(f.campos, 'animales_20m2'),
          densidad: valor(f.campos, 'densidad_fila_ind_m2'),
        });
      }
    } else if (b.codigo === 'OTRAS_ESPECIES') {
      for (const f of b.filas) {
        for (const c of f.campos) {
          if (!c.items || c.codigo === 'grupos_otras_especies') continue;
          const t = c.texto.replace(/^Especies de /i, '');
          const grupo = t.charAt(0).toUpperCase() + t.slice(1);
          for (const it of c.items) filas.push({ grupo, especie: it, estadio: '—', individuos: '—', densidad: '—' });
        }
      }
    }
  }
  return filas;
}
