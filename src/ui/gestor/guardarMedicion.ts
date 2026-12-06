import type { GestorProyecto } from '@/domain/capas';
import { mostrarAviso } from '@/ui/shared/aviso';
import type { MedicionParaGuardar } from '@/ui/shared/herramientaMedir';
import { abrirModal } from '@/ui/shared/modal';

/** La capa nueva se crea como hasta ahora: azul cielo con relleno suave. */
const COLOR_CAPA_NUEVA = '#38bdf8';
const OPACIDAD_CAPA_NUEVA = 0.35;

type Destino = 'nueva' | 'existente';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function bloque(etiqueta: string, campo: HTMLElement): HTMLElement {
  const b = el('div', 'bloque-modal');
  b.append(el('span', 'campo-etiqueta', etiqueta), campo);
  return b;
}

/**
 * Ventana «Guardar medición» del escritorio: la medición va a una capa nueva del proyecto o se añade a una capa
 * existente de las que están en el panel de Capas del proyecto (las propias; las compartidas son de solo lectura).
 * Devuelve true si se guardó y false si se cerró sin guardar (la medición sigue abierta).
 */
export function pedirDestinoMedicion(medicion: MedicionParaGuardar, proyecto: GestorProyecto): Promise<boolean> {
  return new Promise((resolver) => {
    const existentes = proyecto.capasEnPanel.filter((c) => c.propia !== false);
    let destino: Destino = 'nueva';
    let resuelto = false;
    const terminar = (guardada: boolean): void => {
      if (resuelto) return;
      resuelto = true;
      resolver(guardada);
    };

    const cont = el('div');
    cont.style.display = 'flex';
    cont.style.flexDirection = 'column';
    cont.style.gap = '16px';

    cont.append(el('p', 'dato-mono', `${medicion.modo === 'area' ? 'Superficie' : 'Distancia'}: ${medicion.valor}`));

    // Destino: capa nueva | capa existente
    const selector = el('div', 'segmentado destino-medicion');
    selector.setAttribute('role', 'group');
    selector.setAttribute('aria-label', 'Destino de la medición');
    const botonNueva = el('button', 'seg-opcion', 'Capa nueva');
    const botonExistente = el('button', 'seg-opcion', 'Añadir a capa existente');
    for (const b of [botonNueva, botonExistente]) b.type = 'button';
    botonExistente.disabled = existentes.length === 0;
    selector.append(botonNueva, botonExistente);

    // Capa nueva: nombre
    const nombre = el('input', 'campo-texto');
    nombre.type = 'text';
    nombre.maxLength = 80;
    nombre.value = `Medición (${medicion.valor})`;
    nombre.autocomplete = 'off';
    const bloqueNueva = bloque('Nombre de la capa', nombre);

    // Capa existente: lista de capas del proyecto
    const lista = el('select', 'campo-texto');
    lista.setAttribute('aria-label', 'Capa del proyecto');
    for (const c of existentes) {
      const o = el('option', undefined, `${c.nombre} · ${c.nElementos} ${c.nElementos === 1 ? 'elemento' : 'elementos'}`);
      o.value = c.id;
      lista.append(o);
    }
    const bloqueExistente = bloque('Capa del proyecto', lista);
    if (existentes.length === 0) bloqueExistente.append(el('p', 'nota', 'No hay capas del proyecto a las que añadir la medición.'));

    const pintar = (): void => {
      botonNueva.setAttribute('aria-pressed', String(destino === 'nueva'));
      botonExistente.setAttribute('aria-pressed', String(destino === 'existente'));
      bloqueNueva.hidden = destino !== 'nueva';
      bloqueExistente.hidden = destino !== 'existente';
    };
    botonNueva.addEventListener('click', () => {
      destino = 'nueva';
      pintar();
    });
    botonExistente.addEventListener('click', () => {
      destino = 'existente';
      pintar();
    });
    pintar();
    cont.append(selector, bloqueNueva, bloqueExistente);

    const guardar = async (cerrar: () => void, boton: HTMLButtonElement): Promise<void> => {
      boton.disabled = true;
      try {
        if (destino === 'nueva') {
          const texto = nombre.value.trim();
          if (!texto) return mostrarAviso('Escribe un nombre para la capa.', 'error');
          const capa = await proyecto.anadir(texto, { type: 'FeatureCollection', features: [medicion.elemento] });
          proyecto.editar(capa.id, { color: COLOR_CAPA_NUEVA, opacidad: OPACIDAD_CAPA_NUEVA });
          mostrarAviso(`Medición guardada en «${capa.nombre}»`);
        } else {
          const id = lista.value;
          const capa = await proyecto.anadirElementos(id, [medicion.elemento]);
          if (!capa.visible) proyecto.alternarVisible(id, true); // para que se vea dónde ha quedado
          mostrarAviso(`Medición añadida a «${capa.nombre}»`);
        }
        terminar(true);
        cerrar();
      } catch (e) {
        console.warn('No se pudo guardar la medición', e);
        mostrarAviso('No se pudo guardar la medición.', 'error');
      } finally {
        boton.disabled = false;
      }
    };

    const m = abrirModal({
      etiqueta: 'Medición',
      titulo: 'Guardar medición',
      contenido: cont,
      botones: [{ texto: 'Cancelar', clase: 'suave' }, { texto: 'Guardar', clase: 'acento', alPulsar: guardar }],
      alCerrar: () => terminar(false),
    });
    nombre.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') m.botones[1]?.click();
    });
    nombre.focus();
    nombre.select();
  });
}
