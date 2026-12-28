import { archivoFoto, type DetalleNube, type FotoNube } from '@/data/api/lecturaApi';
import { nombreArchivoSeguro, nombresFotos } from '@/domain/nombres';
import { zipSync } from 'fflate';
import { puede } from '@/domain/permisos';
import { describirRespuestas, etiquetaRegistro, type CampoDetalle } from '@/domain/formularios/detalle';
import { iconoCerrar, iconoDescargar, iconoLapiz, iconoMira, iconoReloj } from '@/ui/shared/iconos';
import { mostrarAviso } from '@/ui/shared/aviso';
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

/** Bloques que no se enseñan en la web. */
const BLOQUES_OCULTOS = new Set(['RESUMEN', 'PRESENCIA']);

/**
 * «Otras especies»: cada grupo marcado (aves, reptiles…) es su propio bloque con un cajetín gris, y las observaciones también.
 * La pregunta de qué grupos hay no se muestra (cada grupo con especies ya sale), y sin respuesta no sale nada.
 */
function bloqueOtraEspecie(c: CampoDetalle): HTMLElement[] {
  if (c.codigo === 'grupos_otras_especies') return [];
  const sec = el('section', 'det-bloque');
  const caja = el('div', 'det-campos det-fila');
  if (c.items) {
    // «Especies de aves» → «Aves»
    const t = c.texto.replace(/^Especies de /i, '');
    sec.append(el('h3', 'etiqueta-sec', t.charAt(0).toUpperCase() + t.slice(1)));
    for (const it of c.items) caja.append(el('div', 'det-campo-valor', it));
  } else {
    sec.append(el('h3', 'etiqueta-sec', c.texto));
    caja.append(el('div', 'det-campo-valor det-texto', c.valor));
  }
  sec.append(caja);
  return [sec];
}

export interface VistaDetalle {
  elemento: HTMLElement;
  /** Libera las fotos cargadas en memoria (al cerrar el detalle). */
  liberar(): void;
}

/**
 * Ficha de un registro de la nube para el gestor: datos del punto, las respuestas por bloques (con etiquetas, no códigos)
 * y las fotos. Las fotos se piden a la API con el token (no hay enlaces públicos) y se muestran al llegar.
 */
export function crearFichaDetalle(d: DetalleNube, opts: { alVolver(): void; alVerArea(clave: string): string | null; alEditar?(): void; alHistorial?(): void; textoVolver?: string }): VistaDetalle {
  const r = d.registro;
  const raiz = el('div', 'det');
  const urls: string[] = [];
  let liberada = false;
  let cerrarVisor: (() => void) | null = null;

  // Cabecera: volver, estado y nombre
  const cab = el('div', 'det-cab');
  const volver = el('button', 'btn btn-suave btn-mini');
  volver.type = 'button';
  volver.textContent = opts.textoVolver ?? '‹ Registros';
  volver.addEventListener('click', opts.alVolver);
  const [claseChip, textoChip] = CHIP[r.estado] ?? ['borrador', r.estado];
  cab.append(volver, el('span', `chip-estado ${claseChip}`, textoChip));
  const accionesCab = el('div', 'det-acciones');
  const boton = (texto: string, icono: string, alPulsar: () => void, clase = 'det-editar'): void => {
    const b = el('button', `btn btn-suave btn-mini ${clase}`);
    b.type = 'button';
    b.insertAdjacentHTML('beforeend', icono);
    b.append(el('span', undefined, texto));
    b.addEventListener('click', alPulsar);
    accionesCab.append(b);
  };
  if (opts.alHistorial) boton('Historial', iconoReloj(14), opts.alHistorial, 'det-historial');
  if (opts.alEditar) boton('Editar', iconoLapiz(14), opts.alEditar);
  if (accionesCab.childElementCount) cab.append(accionesCab);
  const titulo = el('div', 'det-titulo');
  titulo.append(el('div', 'det-nombre', etiquetaRegistro(r)), el('div', 'nota', `${d.definicion?.nombre ?? r.id_formulario} · versión ${r.version}`));
  raiz.append(cab, titulo);

  // Datos del punto
  const datos = el('dl', 'det-datos');
  const fila = (k: string, v: string, mono = false): void => {
    datos.append(el('dt', undefined, k), el('dd', mono ? 'dato-mono' : undefined, v));
  };
  fila('Técnico', r.tecnico_nombre);
  fila('Fecha y hora', fechaHora(r.fecha_hora));
  if (r.lat !== null && r.lon !== null) fila('Posición', `${r.lat.toFixed(6)}, ${r.lon.toFixed(6)}`, true);
  if (r.precision_m !== null) fila('Precisión', `${Math.round(r.precision_m)} m`, true);
  if (r.altitud_m !== null) fila('Altitud', `${Math.round(r.altitud_m)} m`, true);
  fila('Enviada', fechaHora(r.enviado_en));
  raiz.append(datos);
  // Respuestas por bloques
  if (!d.definicion) {
    raiz.append(el('p', 'nota', 'No se encontró la definición de esta versión del formulario: no se pueden mostrar las respuestas.'));
  } else {
    for (const b of describirRespuestas(d.definicion, d.respuestas)) {
      // Fuera de la web: el resumen del transecto y la pregunta de presencia (si hay especies, ya se ven; si no, no hay nada que mostrar)
      if (BLOQUES_OCULTOS.has(b.codigo)) continue;
      if (b.codigo === 'OTRAS_ESPECIES') {
        for (const f of b.filas) for (const c of f.campos) raiz.append(...bloqueOtraEspecie(c));
        continue;
      }
      const sec = el('section', 'det-bloque');
      sec.append(el('h3', 'etiqueta-sec', b.titulo));
      for (const f of b.filas) {
        const caja = el('div', 'det-campos det-fila');
        if (f.numero !== null) caja.append(el('div', 'det-fila-titulo', b.codigo === 'ESPECIES_LANGOSTA' ? `Especie ${f.numero}` : `Fila ${f.numero}`));
        for (const c of f.campos) {
          const campo = el('div', 'det-campo');
          // Un bloque de un solo campo de texto (las observaciones generales): el título del bloque ya lo dice, sobra la etiqueta
          const solo = b.codigo === 'OBSERVACIONES' && c.tipo === 'TEXTO';
          if (!solo) campo.append(el('div', 'det-campo-etiqueta', c.texto));
          const valor = el('div', c.tipo === 'TEXTO' ? 'det-campo-valor det-texto' : 'det-campo-valor', c.valor);
          if (c.poligono) {
            const clave = `${b.codigo}|${f.numero ?? 0}|${c.codigo}`;
            const ver = el('button', 'btn btn-suave btn-mini det-ver');
            ver.type = 'button';
            ver.dataset['clave'] = clave;
            ver.title = 'Resaltar esta área en el mapa';
            ver.setAttribute('aria-pressed', 'false');
            ver.insertAdjacentHTML('beforeend', iconoMira(14));
            ver.append(el('span', undefined, 'Ver'));
            ver.addEventListener('click', () => {
              const activa = opts.alVerArea(clave);
              for (const o of raiz.querySelectorAll<HTMLButtonElement>('.det-ver')) {
                const on = o.dataset['clave'] === activa;
                o.setAttribute('aria-pressed', String(on));
                o.classList.toggle('btn-acento', on);
                o.classList.toggle('btn-suave', !on);
              }
            });
            const fila = el('div', 'det-valor-fila');
            fila.append(valor, ver);
            campo.append(fila);
          } else {
            campo.append(valor);
          }
          caja.append(campo);
        }
        sec.append(caja);
      }
      raiz.append(sec);
    }
  }

  // Fotos (el visor lee esta lista: las que llegan después de abrirlo también cuentan)
  const nombreBase = nombreArchivoSeguro(r.nombre_punto || etiquetaRegistro(r));
  const nombresDeFotos = nombresFotos(nombreBase, d.fotos.map((f) => f.numero));
  const fotosVisor: FotoVisor[] = d.fotos.map((f, i) => ({ url: null, pie: `${nombresDeFotos[i]} · ${fechaHora(f.fecha_hora)}${rumbo(f.orientacion_grados)}` }));
  if (d.fotos.length) {
    const sec = el('section', 'det-bloque');
    const cabFotos = el('div', 'det-fotos-cab');
    cabFotos.append(el('h3', 'etiqueta-sec', `Fotos (${d.fotos.length})`));
    const bDescarga = el('button', 'btn btn-suave btn-mini');
    bDescarga.type = 'button';
    bDescarga.insertAdjacentHTML('beforeend', iconoDescargar(14));
    bDescarga.append(el('span', undefined, d.fotos.length === 1 ? 'Descargar' : 'Descargar todas'));
    bDescarga.title = d.fotos.length === 1 ? `Descargar ${nombresDeFotos[0]}.jpg` : `Descargar ${nombreBase}.zip con las fotos`;
    bDescarga.addEventListener('click', () => {
      bDescarga.disabled = true;
      void descargarFotos().finally(() => (bDescarga.disabled = false));
    });
    if (puede('descargar_fotos')) cabFotos.append(bDescarga);
    sec.append(cabFotos);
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

  /** Una foto se baja como `<punto>_<n>.jpg`; varias, en un `<punto>.zip` con cada foto llamada así. */
  async function descargarFotos(): Promise<void> {
    try {
      const blobs: Uint8Array[] = [];
      for (const f of d.fotos) blobs.push(new Uint8Array(await (await archivoFoto(r.id, f.id)).arrayBuffer()));
      let bytes: Uint8Array;
      let nombre: string;
      let mime: string;
      if (blobs.length === 1) {
        bytes = blobs[0]!;
        nombre = `${nombresDeFotos[0]}.jpg`;
        mime = 'image/jpeg';
      } else {
        const archivos: Record<string, Uint8Array> = {};
        blobs.forEach((b, i) => (archivos[`${nombresDeFotos[i]}.jpg`] = b));
        bytes = zipSync(archivos, { level: 0 });
        nombre = `${nombreBase}.zip`;
        mime = 'application/zip';
      }
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
      const a = el('a');
      a.href = url;
      a.download = nombre;
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      mostrarAviso('No se pudieron descargar las fotos.', 'error');
    }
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
