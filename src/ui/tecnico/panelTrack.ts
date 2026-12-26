import { puede } from '@/domain/permisos';
import type { Instantanea, TrackRecorder } from '@/domain/tracks/trackRecorder';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoPlay, iconoStop } from '@/ui/shared/iconos';
import type { Traza } from '@/ui/shared/mapa';
import { crearPopover } from '@/ui/shared/superficies';

const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);
const hora = (t: number) => new Date(t).toLocaleTimeString('es-ES');
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/**
 * Panel del recorrido (popover bajo la cabecera, centrado): iniciar y finalizar (no hay pausa).
 * Los recorridos ya subidos se consultan en la capa «Recorridos de técnicos», no aquí.
 * Este panel solo manda órdenes al grabador y pinta su estado: cerrarlo NO detiene la grabación.
 * El botón de la cabecera se pone coral al grabar (sin puntos que parpadeen).
 */
export function montarPanelTrack(opts: {
  boton: HTMLButtonElement;
  grabador: TrackRecorder;
  /** Línea del recorrido en curso */
  trazaEnCurso: Traza;
}): void {
  const { boton, grabador, trazaEnCurso } = opts;
  if (!puede('grabar_recorridos')) return;

  const cont = el('div');
  const cab = el('div', 'popover-cab');
  const stats = el('span', 'dato-mono');
  cab.append(el('span', 'etiqueta-sec', 'Registro de track'), stats);
  const botones = el('div', 'tk-botones');
  const datos = el('div', 'tk-datos');
  const nota = el('p', 'nota', 'Si haces otro recorrido el mismo día, se une a este mismo archivo. Se cierra solo a las 23:59.');
  nota.style.margin = '8px 4px 0';
  cont.append(cab, botones, datos, nota);

  crearPopover({
    boton,
    zona: 'cabecera',
    alinear: 'centro',
    etiqueta: 'Recorrido (track)',
    contenido: cont,
    ancho: 'tk-ancho',
  });

  let confirmando = false;
  let ocupado = false;

  function btn(texto: string, clase: string, icono: string, accion: () => Promise<void> | void): HTMLButtonElement {
    const b = el('button', `btn ${clase}`);
    b.type = 'button';
    b.innerHTML = icono;
    b.append(document.createTextNode(texto));
    b.disabled = ocupado;
    b.addEventListener('click', () => void ejecutar(accion));
    return b;
  }

  async function ejecutar(accion: () => Promise<void> | void): Promise<void> {
    if (ocupado) return;
    ocupado = true;
    pintar(grabador.instantanea);
    try {
      await accion();
    } catch (e) {
      mostrarAviso(msg(e), 'error');
    } finally {
      ocupado = false;
      pintar(grabador.instantanea);
    }
  }

  function pintar(i: Instantanea): void {
    const reg = i.registro;
    stats.textContent = reg ? `${reg.pointCount} pts · ${km(reg.lengthM)}` : '';
    if (reg) {
      let t = '';
      if (i.ultimo) t = `último ${hora(i.ultimo.t)} · ±${Math.round(i.ultimo.acc ?? 0)} m`;
      else if (i.estado === 'grabando') t = 'esperando el primer punto GPS…';
      datos.textContent = t;
      datos.hidden = !t;
    } else {
      datos.hidden = true;
    }

    botones.replaceChildren();
    if (i.estado === 'inactivo') {
      confirmando = false;
      botones.className = 'tk-botones uno';
      botones.append(
        btn('Iniciar track', 'btn-acento', iconoPlay(14), async () => {
          trazaEnCurso.limpiar();
          await grabador.iniciar();
        }),
      );
      return;
    }
    botones.className = 'tk-botones';
    if (confirmando) {
      botones.append(
        btn('Cancelar', 'btn-suave', '', () => void (confirmando = false)),
        btn('Sí, finalizar', 'btn-coral', iconoStop(14), async () => {
          confirmando = false;
          const fin = await grabador.parar();
          mostrarAviso(
            fin.unido
              ? `Recorrido guardado y unido al de hoy: ${fin.pointCount} puntos, ${km(fin.lengthM)} en total.`
              : `Recorrido guardado: ${fin.pointCount} puntos, ${km(fin.lengthM)}.`,
          );
        }),
      );
      return;
    }
    botones.className = 'tk-botones uno';
    botones.append(btn('Finalizar', 'btn-coral', iconoStop(14), () => void (confirmando = true)));
  }

  // El botón de la cabecera refleja el estado aunque el panel esté cerrado: coral = grabando, ámbar = en pausa.
  const pintarBoton = (i: Instantanea): void => {
    boton.classList.toggle('grabando', i.estado === 'grabando');
    boton.setAttribute(
      'aria-label',
      i.estado === 'grabando' ? 'Recorrido (track): grabando' : 'Recorrido (track)',
    );
  };

  grabador.suscribir((i) => {
    pintarBoton(i);
    pintar(i);
  });
  pintarBoton(grabador.instantanea);
  pintar(grabador.instantanea);
}
