import { puede } from '@/domain/permisos';
import { detalleRegistro, historialNube, restaurarNube, type DetalleNube } from '@/data/api/lecturaApi';
import { detalleDesdeInstantanea, resumirCambios, TEXTO_ACCION, type EntradaHistorial } from '@/domain/formularios/historial';
import { mostrarAviso } from '@/ui/shared/aviso';
import { abrirModal, type ModalAbierto } from '@/ui/shared/modal';
import { crearFichaDetalle, type VistaDetalle } from './fichaDetalle';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const fechaHora = (iso: string): string => new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Historial de cambios de un registro (solo el gestor): quién cambió qué y cuándo, con «Ver cómo estaba» y «Restaurar».
 * Restaurar vuelve a como estaba ANTES de ese cambio (y queda anotado en el historial, así que también se puede deshacer).
 */
export async function abrirHistorial(id: string, opts: { alCambiar(): void }): Promise<void> {
  let entradas: EntradaHistorial[];
  let actual: DetalleNube;
  try {
    [entradas, actual] = await Promise.all([historialNube(id), detalleRegistro(id)]);
  } catch (e) {
    mostrarAviso(e instanceof Error ? e.message : 'No se pudo cargar el historial.', 'error');
    return;
  }

  const contenido = el('div');
  let modal: ModalAbierto | null = null;
  let vista: VistaDetalle | null = null;

  const lista = (): void => {
    vista?.liberar();
    vista = null;
    contenido.replaceChildren();
    if (entradas.length === 0) {
      contenido.append(el('p', 'nota', 'Esta ficha no se ha modificado desde que se envió.'));
      return;
    }
    const ul = el('div', 'hist-lista');
    entradas.forEach((e, i) => {
      // «Después» de este cambio = cómo estaba antes del siguiente cambio con instantánea (más reciente), o la ficha actual si no hay.
      const siguiente = entradas.slice(0, i).reverse().find((x) => x.instantanea) ?? null;
      const item = el('div', 'hist-item');
      const cab = el('div', 'hist-item-cab');
      cab.append(el('span', 'hist-accion', TEXTO_ACCION[e.accion] ?? e.accion), el('span', 'nota', `${fechaHora(e.en)} · ${e.usuario}`));
      item.append(cab);
      if (e.detalle) item.append(el('div', 'nota', e.detalle));
      if (e.instantanea) {
        const antes = detalleDesdeInstantanea(id, e.instantanea, e.en, actual.definicion, actual.registro.tecnico_nombre);
        const despues = siguiente?.instantanea ? detalleDesdeInstantanea(id, siguiente.instantanea, siguiente.en, actual.definicion, actual.registro.tecnico_nombre) : actual;
        const cambios = resumirCambios(antes, despues);
        if (cambios.length) {
          const ulc = el('ul', 'hist-cambios');
          for (const c of cambios) ulc.append(el('li', undefined, c));
          item.append(ulc);
        }
        const botones = el('div', 'hist-botones');
        const ver = el('button', 'btn btn-suave btn-mini', 'Ver cómo estaba');
        ver.type = 'button';
        ver.addEventListener('click', () => {
          contenido.replaceChildren();
          vista = crearFichaDetalle(antes, { alVolver: lista, alVerArea: () => null, textoVolver: '‹ Historial' });
          vista.elemento.classList.add('hist-ver');
          contenido.append(vista.elemento);
        });
        botones.append(ver);
        if (e.accion !== 'BORRADO' && puede('restaurar_fichas')) {
          const rest = el('button', 'btn btn-acento btn-mini', 'Restaurar esta versión');
          rest.type = 'button';
          rest.addEventListener('click', () => confirmarRestaurar(e));
          botones.append(rest);
        }
        item.append(botones);
      }
      ul.append(item);
    });
    contenido.append(ul);
  };

  const confirmarRestaurar = (e: EntradaHistorial): void => {
    const cuerpo = el('div');
    cuerpo.append(el('p', 'nota', `La ficha volverá a como estaba antes del cambio del ${fechaHora(e.en)}. El estado actual quedará anotado en el historial por si quieres deshacerlo.`));
    abrirModal({
      etiqueta: 'Historial',
      titulo: 'Restaurar esta versión',
      contenido: cuerpo,
      botones: [
        { texto: 'Cancelar', clase: 'suave' },
        {
          texto: 'Restaurar',
          clase: 'acento',
          alPulsar: async (cerrar, boton) => {
            boton.disabled = true;
            try {
              await restaurarNube(id, e.n);
              cerrar();
              modal?.cerrar();
              mostrarAviso('Versión restaurada.');
              opts.alCambiar();
            } catch (err) {
              boton.disabled = false;
              mostrarAviso(err instanceof Error ? err.message : 'No se pudo restaurar esa versión.', 'error');
            }
          },
        },
      ],
    });
  };

  lista();
  modal = abrirModal({ etiqueta: 'Ficha', titulo: 'Historial de cambios', contenido, alCerrar: () => vista?.liberar() });
}
