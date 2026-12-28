import { textoAPoligono } from './geometria';
import { bloqueVisible, preguntaVisible, valorVacio, type Indice } from './motor';
import type { FotoLocal, PreguntaDef, RegistroLocal, Valor } from './tipos';

/** Foto lista para enviar: la foto local con su contenido en base64. */
export interface FotoParaEnviar {
  foto: FotoLocal;
  /** Sin contenido si la foto ya está en la nube. */
  datos_base64?: string;
}

/** Cuerpo de PUT /api/registros/{id} (contrato en api/README.md). Las áreas (GEOMETRIA) viajan como respuestas, con el GeoJSON del polígono como texto. */
export interface CuerpoRegistro {
  id_formulario: string;
  version: number;
  nombre_punto: string | null;
  /** Solo lo pone la web del gestor al editar: esas ediciones (y no las de la app de campo) quedan en el histórico. */
  origen?: 'web';
  fecha_hora: string;
  lat: number | null;
  lon: number | null;
  altitud_m: number | null;
  precision_m: number | null;
  estado: string;
  respuestas: Array<{ id: string; pregunta: string; fila: number | null; valor: string | number }>;
  fotos: Array<{
    id: string;
    pregunta: string;
    fila: number | null;
    fecha_hora: string;
    lat: number | null;
    lon: number | null;
    orientacion_grados: number | null;
    numero: number | null;
    /** Ausente en las fotos que ya están en la nube. */
    datos_base64?: string;
  }>;
}

const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

/**
 * UUID derivado de (registro, pregunta, fila, opción): al reenviar el registro cada respuesta conserva el mismo id, así el
 * servidor la actualiza en vez de borrar y crear de nuevo. Formato UUID v4 (versión y variante fijadas).
 */
export async function uuidDeterminista(semilla: string): Promise<string> {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(semilla))).slice(0, 16);
  h[6] = ((h[6] ?? 0) & 0x0f) | 0x40;
  h[8] = ((h[8] ?? 0) & 0x3f) | 0x80;
  const s = hex(h);
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

type Valores = Array<string | number>;

/** Convierte el valor guardado en la lista de valores que viajan (una por opción en las de selección múltiple). */
function valoresAEnviar(p: PreguntaDef, v: Valor | undefined): Valores {
  switch (p.tipo_respuesta) {
    case 'OPCION_MULTIPLE':
      return Array.isArray(v) ? v : [];
    case 'FOTO': // va en «fotos»
      return [];
    case 'GEOMETRIA': // el polígono (GeoJSON en texto); si no es válido no se envía y la ficha no habría podido completarse
      return typeof v === 'string' && textoAPoligono(v) ? [v] : [];
    default:
      if (valorVacio(v) || Array.isArray(v)) return [];
      return [v as string | number];
  }
}

/** Respuestas visibles de la ficha, con id estable, listas para el servidor. Las preguntas ocultas no se envían. */
export async function construirEnvio(ind: Indice, reg: RegistroLocal, fotos: FotoParaEnviar[] = []): Promise<CuerpoRegistro> {
  const respuestas: CuerpoRegistro['respuestas'] = [];
  const fotosEnviar: CuerpoRegistro['fotos'] = [];
  for (const b of ind.bloques) {
    if (!bloqueVisible(ind, reg, b.codigo)) continue;
    const filas = b.repetible ? (reg.filas[b.codigo] ?? []) : [undefined];
    for (const [i, fila] of filas.entries()) {
      for (const p of b.preguntas) {
        if (!preguntaVisible(ind, reg, p.codigo, fila)) continue;
        if (p.tipo_respuesta === 'FOTO') {
          // Solo viajan las fotos de preguntas y filas que siguen visibles (las de filas quitadas ya se borraron al quitarlas).
          for (const f of fotos.filter((x) => x.foto.pregunta === p.codigo && x.foto.filaUid === (fila?.uid ?? null))) {
            fotosEnviar.push({
              id: f.foto.id,
              pregunta: p.codigo,
              fila: fila ? i + 1 : null,
              fecha_hora: new Date(f.foto.fecha_hora).toISOString(),
              lat: f.foto.lat,
              lon: f.foto.lon,
              orientacion_grados: f.foto.azimut === null || f.foto.azimut === undefined ? null : Math.round(f.foto.azimut) % 360,
              numero: f.foto.numero ?? null,
              datos_base64: f.datos_base64,
            });
          }
          continue;
        }
        const bruto = fila ? fila.valores[p.codigo] : reg.valores[p.codigo];
        for (const valor of valoresAEnviar(p, bruto)) {
          const n = fila ? i + 1 : null;
          const id = await uuidDeterminista(`${reg.id}|${p.codigo}|${n ?? ''}|${p.tipo_respuesta === 'OPCION_MULTIPLE' ? valor : ''}`);
          respuestas.push({ id, pregunta: p.codigo, fila: n, valor });
        }
      }
    }
  }
  return {
    id_formulario: reg.id_formulario,
    version: reg.version,
    nombre_punto: reg.nombre_punto,
    fecha_hora: new Date(reg.fecha_hora).toISOString(),
    lat: reg.lat,
    lon: reg.lon,
    altitud_m: reg.altitud_m,
    precision_m: reg.precision_m,
    estado: reg.estado,
    respuestas,
    fotos: fotosEnviar,
  };
}
