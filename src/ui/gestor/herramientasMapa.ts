import { iconoRegla } from '@/ui/shared/iconos';
import { crearDesplegable } from '@/ui/shared/superficies';

export interface HerramientasMapa {
  /** Marca «Medir» como activa o no (relleno de acento, como los botones abiertos del HUD). */
  marcarMedir(activa: boolean): void;
}

/**
 * Panel «Herramientas» del mapa del gestor. Se despliega bajo los botones del HUD (no modal), con la misma anchura
 * que ellos y encima del resto de paneles. De momento solo ofrece la medición: «Medir» activa o desactiva la herramienta
 * (alterna) y el panel NO se cierra al elegirla; la barra de medición aparece justo debajo.
 * Para añadir una herramienta, se añade un botón más a `lista` con la clase `herramienta`.
 */
export function montarHerramientasMapa(opts: { boton: HTMLButtonElement; anclaje: HTMLElement; alMedir: () => void }): HerramientasMapa {
  const panel = crearDesplegable({ boton: opts.boton, anclaje: opts.anclaje, titulo: 'Herramientas', cabecera: false });

  const lista = document.createElement('div');
  lista.className = 'herramientas-lista';

  const medir = document.createElement('button');
  medir.type = 'button';
  medir.className = 'herramienta';
  medir.setAttribute('aria-pressed', 'false');
  medir.innerHTML = `<span class="herramienta-icono" style="--herramienta-icono:var(--acento-tinta)">${iconoRegla(16)}</span><span class="herramienta-texto">Medir</span>`;
  medir.addEventListener('click', () => opts.alMedir());
  lista.append(medir);

  panel.cuerpo.append(lista);
  return {
    marcarMedir(activa) {
      medir.setAttribute('aria-pressed', String(activa));
    },
  };
}
