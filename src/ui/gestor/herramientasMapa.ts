import { iconoRegla } from '@/ui/shared/iconos';
import { crearDesplegable } from '@/ui/shared/superficies';

/**
 * Panel «Herramientas» del mapa del gestor. Se despliega bajo los botones del HUD (no modal) con la misma anchura que
 * ellos y se coloca encima del panel de Capas. De momento solo ofrece la medición; al elegirla se cierra y empieza a medir.
 * Para añadir una herramienta, se añade un botón más a `lista` con la clase `herramienta`.
 */
export function montarHerramientasMapa(opts: { boton: HTMLButtonElement; anclaje: HTMLElement; alMedir: () => void }): void {
  const panel = crearDesplegable({ boton: opts.boton, anclaje: opts.anclaje, titulo: 'Herramientas', cabecera: false });

  const lista = document.createElement('div');
  lista.className = 'herramientas-lista';

  const medir = document.createElement('button');
  medir.type = 'button';
  medir.className = 'herramienta';
  medir.innerHTML = `<span style="display:inline-flex;color:var(--acento-tinta)">${iconoRegla(16)}</span><span class="herramienta-texto">Medir</span>`;
  medir.addEventListener('click', () => {
    panel.cerrar();
    opts.alMedir();
  });
  lista.append(medir);

  panel.cuerpo.append(lista);
}
