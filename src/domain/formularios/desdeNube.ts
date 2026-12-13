import type { RespuestaNube } from './detalle';
import { crearRegistroVacio, indexar, nuevoUid, recalcular } from './motor';
import type { DefinicionFormulario, FilaLocal, RegistroLocal, Valor } from './tipos';

/** Fecha de la nube (ISO) → lo que guarda un campo «fecha y hora» (hora local, «AAAA-MM-DDThh:mm»). */
function fechaLocal(iso: string): string {
  const d = new Date(iso);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Valor de una pregunta a partir de sus respuestas en la nube: lo contrario de lo que hace `construirEnvio` al enviar. */
function valorDe(tipo: string, rs: RespuestaNube[]): Valor {
  switch (tipo) {
    case 'OPCION_MULTIPLE':
      return rs.map((r) => r.valor_opcion).filter((c): c is string => c !== null);
    case 'OPCION':
    case 'SI_NO':
      return rs.find((r) => r.valor_opcion !== null)?.valor_opcion ?? null;
    case 'NUMERO_ENTERO':
    case 'NUMERO_DECIMAL':
    case 'CALCULADO':
      return rs.find((r) => r.valor_numero !== null)?.valor_numero ?? null;
    case 'FECHA_HORA': {
      const f = rs.find((r) => r.valor_fecha)?.valor_fecha;
      return f ? fechaLocal(f) : null;
    }
    default: // TEXTO, GEOMETRIA (el polígono viaja como texto)
      return rs.find((r) => r.valor_texto)?.valor_texto ?? null;
  }
}

export interface CabeceraNube {
  id: string;
  nombre_punto: string | null;
  fecha_hora: string;
  lat: number | null;
  lon: number | null;
  altitud_m: number | null;
  precision_m: number | null;
  estado: string;
  modificado_en: string;
}

/**
 * Reconstruye la ficha tal como la editaría el técnico (valores y filas) a partir de lo guardado en la nube, para abrirla en
 * el editor. Las filas de los bloques repetibles se numeran 1, 2, 3… igual que en el servidor, así al guardar cada respuesta
 * conserva su identificador.
 */
export function registroDesdeNube(cab: CabeceraNube, respuestas: RespuestaNube[], def: DefinicionFormulario): RegistroLocal {
  const ind = indexar(def);
  const reg = crearRegistroVacio(def, cab.id, Date.parse(cab.fecha_hora));
  reg.nombre_punto = cab.nombre_punto;
  reg.fecha_hora = Date.parse(cab.fecha_hora);
  reg.lat = cab.lat;
  reg.lon = cab.lon;
  reg.altitud_m = cab.altitud_m;
  reg.precision_m = cab.precision_m;
  reg.estado = cab.estado === 'BORRADOR' || cab.estado === 'VALIDADO' ? cab.estado : 'COMPLETO';
  reg.modificado = Date.parse(cab.modificado_en);
  reg.pendienteNube = false;
  for (const b of ind.bloques) {
    if (!b.repetible) {
      for (const p of b.preguntas) {
        if (p.tipo_respuesta === 'FOTO') continue;
        const v = valorDe(p.tipo_respuesta, respuestas.filter((r) => r.pregunta === p.codigo && r.fila === null));
        if (v !== null && !(Array.isArray(v) && v.length === 0)) reg.valores[p.codigo] = v;
      }
      continue;
    }
    const codigos = new Set(b.preguntas.map((p) => p.codigo));
    const numeros = [...new Set(respuestas.filter((r) => codigos.has(r.pregunta) && r.fila !== null).map((r) => r.fila as number))].sort((x, y) => x - y);
    const filas: FilaLocal[] = [];
    for (const n of numeros) {
      const valores: Record<string, Valor> = {};
      for (const p of b.preguntas) {
        if (p.tipo_respuesta === 'FOTO') continue;
        valores[p.codigo] = valorDe(p.tipo_respuesta, respuestas.filter((r) => r.pregunta === p.codigo && r.fila === n));
        if (valores[p.codigo] === null && p.tipo_respuesta === 'SI_NO') valores[p.codigo] = 'NO';
      }
      filas.push({ uid: nuevoUid(), valores });
    }
    reg.filas[b.codigo] = filas;
  }
  recalcular(ind, reg);
  return reg;
}
