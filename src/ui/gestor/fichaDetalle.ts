import { archivoFoto, type DetalleNube, type FotoNube } from '@/data/api/lecturaApi';
import { describirRespuestas, etiquetaRegistro } from '@/domain/formularios/detalle';
import { iconoCerrar, iconoMira } from '@/ui/shared/iconos';
import { abrirVisorFotos, type FotoVisor } from './visorFotos';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const CHIP: Record<string, [string, string]> = {
  BORRADOR: ['borrador', 'Borrador'],
  COMPLETO: ['completo', 'Completa'],
  VALIDADO: ['enviada', 'Validada'],
};

const fechaHora = (iso: string | null): string => (iso ? new Date(iso).toLocaleString('es-ES') : '—');
const rumbo = (g: number | null): string => (g === null ? '' : ` · rumbo ${Math.round(g)}°`);

export interface VistaDetalle {
  elemento: HTMLElement;
  /** Libera las fotos cargadas en memoria (al cerrar el detalle). */
  liberar(): void;
}

/**
 * Ficha de un registro de la nube para el gestor: datos del punto, las respuestas por bloques (con etiquetas, no códigos)
 * y las fotos. Las fotos se piden a la API con el token (no hay enlaces públicos) y se muestran al llegar.
 */
export function crearFichaDetalle(d: DetalleNube, opts: { alVolver(): void; alCentrar(): void }): VistaDetalle {
  const r = d.registro;
  const raiz = el('div', 'det');
  const urls: string[] = [];
  let liberada = false;
  let cerrarVisor: (() => void) | null = null;

  // Cabecera: volver, estado y nombre
  const cab = el('div', 'det-cab');
  const volver = el('button', 'btn btn-suave btn-mini');
  volver.type = 'button';
  volver.textContent = '‹ Registros';
  volver.addEventListener('click', opts.alVolver);
  const [claseChip, textoChip] = CHIP[r.estado] ?? ['borrador', r.estado];
  cab.append(volver, el('span', `chip-estado ${claseChip}`, textoChip));
  const titulo = el('div', 'det-titulo');
  titulo.append(el('div', 'det-nombre', etiquetaRegistro(r)), el('div', 'nota', `${d.definicion?.nombre ?? r.id_formulario} · versión ${r.version}`));
  raiz.append(cab, titulo);

  // Datos del punto
  const datos = el('dl', 'det-datos');
  const fila = (k: string, v: string, mono = false): void => {
    datos.append(el('dt', undefined, k), el('dd', mono ? 'dato-mono' : undefined, v));
  };
  fila('Técnico', r.tecnico_email);
  fila('Fecha y hora', fechaHora(r.fecha_hora));
  if (r.lat !== null && r.lon !== null) fila('Posición', `${r.lat.toFixed(6)}, ${r.lon.toFixed(6)}`, true);
  if (r.precision_m !== null) fila('Precisión', `${Math.round(r.precision_m)} m`, true);
  if (r.altitud_m !== null) fila('Altitud', `${Math.round(r.altitud_m)} m`, true);
  fila('Enviada', fechaHora(r.enviado_en));
  raiz.append(datos);
  if (r.lat !== null && r.lon !== null) {
    const centrar = el('button', 'btn btn-suave');
    centrar.type = 'button';
    centrar.insertAdjacentHTML('beforeend', iconoMira(16));
    centrar.append(el('span', undefined, 'Centrar en el mapa'));
    centrar.addEventListener('click', opts.alCentrar);
    raiz.append(centrar);
  }

  // Respuestas por bloques
  if (!d.definicion) {
    raiz.append(el('p', 'nota', 'No se encontró la definición de esta versión del formulario: no se pueden mostrar las respuestas.'));
  } else {
    for (const b of describirRespuestas(d.definicion, d.respuestas)) {
      if (b.codigo === 'RESUMEN') continue; // el resumen del transecto no interesa en la web
      const sec = el('section', 'det-bloque');
      sec.append(el('h3', 'etiqueta-sec', b.titulo));
      for (const f of b.filas) {
        const caja = el('div', f.numero === null ? 'det-campos' : 'det-campos det-fila');
        if (f.numero !== null) caja.append(el('div', 'det-fila-titulo', b.codigo === 'ESPECIES_LANGOSTA' ? `Especie ${f.numero}` : `Fila ${f.numero}`));
        for (const c of f.campos) {
          const campo = el('div', 'det-campo');
          campo.append(el('div', 'det-campo-etiqueta', c.texto), el('div', c.tipo === 'TEXTO' ? 'det-campo-valor det-texto' : 'det-campo-valor', c.valor));
          caja.append(campo);
        }
        sec.append(caja);
      }
      raiz.append(sec);
    }
  }

  // Fotos (el visor lee esta lista: las que llegan después de abrirlo también cuentan)
  const fotosVisor: FotoVisor[] = d.fotos.map((f) => ({ url: null, pie: `${fechaHora(f.fecha_hora)}${rumbo(f.orientacion_grados)}` }));
  if (d.fotos.length) {
    const sec = el('section', 'det-bloque');
    sec.append(el('h3', 'etiqueta-sec', `Fotos (${d.fotos.length})`));
    const rejilla = el('div', 'det-fotos');
    sec.append(rejilla);
    raiz.append(sec);
    const cargas = d.fotos.map((f, i) => {
      const celda = el('button', 'det-foto cargando');
      celda.type = 'button';
      celda.disabled = true;
      celda.setAttribute('aria-label', 'Foto cargando');
      rejilla.append(celda);
      return { f, celda, i };
    });
    void (async () => {
      // De tres en tres: no saturar la conexión ni la función con todas a la vez
      for (let i = 0; i < cargas.length && !liberada; i += 3) {
        await Promise.all(cargas.slice(i, i + 3).map(({ f, celda, i: n }) => cargarFoto(r.id, f, celda, n)));
      }
    })();
  }

  async function cargarFoto(idRegistro: string, f: FotoNube, celda: HTMLButtonElement, n: number): Promise<void> {
    try {
      const blob = await archivoFoto(idRegistro, f.id);
      if (liberada) return;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      celda.classList.remove('cargando');
      celda.disabled = false;
      celda.setAttribute('aria-label', 'Ver la foto grande');
      const img = el('img');
      img.src = url;
      img.alt = '';
      celda.append(img);
      fotosVisor[n]!.url = url;
      celda.addEventListener('click', () => {
        cerrarVisor?.();
        cerrarVisor = abrirVisorFotos({ etiqueta: etiquetaRegistro(r), fotos: fotosVisor, inicial: n });
      });
    } catch {
      if (liberada) return;
      celda.classList.remove('cargando');
      celda.classList.add('con-error');
      celda.setAttribute('aria-label', 'No se pudo cargar la foto');
      celda.innerHTML = iconoCerrar(16);
    }
  }

  return {
    elemento: raiz,
    liberar() {
      liberada = true;
      cerrarVisor?.();
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.length = 0;
    },
  };
}
