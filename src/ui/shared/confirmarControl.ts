import { nombreSugerido } from '@/domain/controles/geometria';
import type { ContornoParaUnir } from './herramientaControl';
import { abrirModal } from './modal';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const fechaCorta = (ms: number): string => new Date(ms).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

/**
 * Ventana de confirmación al unir puntos: nombre del control y la lista de puntos de dentro, que se pueden desmarcar.
 * Devuelve el nombre y los ids elegidos, o null si se cancela. Hacen falta al menos 2 puntos marcados.
 */
export function pedirDatosControl(c: ContornoParaUnir): Promise<{ nombre: string | null; ids: string[] } | null> {
  return new Promise((resolver) => {
    const cont = el('div', 'control-confirmar');

    const nombre = el('input', 'campo-texto');
    nombre.type = 'text';
    nombre.maxLength = 80;
    nombre.value = nombreSugerido(Date.now());
    nombre.autocomplete = 'off';
    nombre.setAttribute('aria-label', 'Nombre del control');
    const bloqueNombre = el('div', 'control-campo');
    bloqueNombre.append(el('span', 'campo-etiqueta', 'Nombre del control'), nombre);

    const lista = el('div', 'control-lista');
    const marcas: Array<{ id: string; caja: HTMLInputElement }> = [];
    for (const p of c.dentro) {
      const fila = el('label', 'casilla-fila');
      const caja = el('input', 'casilla');
      caja.type = 'checkbox';
      caja.checked = true;
      fila.append(caja, el('span', undefined, `${p.etiqueta} · ${fechaCorta(p.fecha)}`));
      lista.append(fila);
      marcas.push({ id: p.id, caja });
    }

    const notas: string[] = [];
    if (c.enOtroControl) notas.push(`${c.enOtroControl} ${c.enOtroControl === 1 ? 'punto de dentro ya está' : 'puntos de dentro ya están'} en otro control y no se incluye${c.enOtroControl === 1 ? '' : 'n'}.`);
    if (c.borradores) notas.push(`${c.borradores} ${c.borradores === 1 ? 'ficha sin completar' : 'fichas sin completar'} no se incluye${c.borradores === 1 ? '' : 'n'} (complétalas y vuelve a unir).`);

    cont.append(bloqueNombre, el('p', 'nota', 'Puntos que se unirán (desmarca los que no quieras):'), lista, ...notas.map((t) => el('p', 'nota', t)));

    let decidido = false;
    const terminar = (r: { nombre: string | null; ids: string[] } | null): void => {
      if (decidido) return;
      decidido = true;
      resolver(r);
    };
    const elegidos = (): string[] => marcas.filter((m) => m.caja.checked).map((m) => m.id);

    const m = abrirModal({
      etiqueta: 'Control',
      titulo: 'Unir puntos en un control',
      contenido: cont,
      botones: [
        { texto: 'Cancelar', clase: 'suave' },
        {
          texto: 'Unir',
          clase: 'acento',
          alPulsar: (cerrar, boton) => {
            const ids = elegidos();
            if (ids.length < 2) {
              boton.textContent = 'Marca al menos 2';
              window.setTimeout(() => (boton.textContent = 'Unir'), 1800);
              return;
            }
            terminar({ nombre: nombre.value.trim() || null, ids });
            cerrar();
          },
        },
      ],
      alCerrar: () => terminar(null),
    });
    nombre.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') m.botones[1]?.click();
    });
    nombre.focus();
    nombre.select();
  });
}
