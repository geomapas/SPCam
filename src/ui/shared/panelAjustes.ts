import { fijarTema, temaActual, type Tema } from './tema';
import { iconoLuna, iconoSol } from './iconos';
import { crearPopover, type Anclaje } from './superficies';

/** Ajustes: la apariencia (claro u oscuro) y, en escritorio, el mapa base (se añade con `anadir`). */
export function montarPanelAjustes(opts: { boton: HTMLButtonElement; /** Escritorio: abrir pegado a un elemento en vez de sobre el dock */ anclado?: Anclaje;
  /** Escritorio: abrir centrado bajo la barra, en el eje de las pestañas (Datos · Mapa · Gestión) */
  centrado?: boolean;
}): { anadir(bloque: HTMLElement): void; cerrar(): void } {
  const cont = document.createElement('div');
  cont.className = 'aj-lista';
  const fila = document.createElement('div');
  fila.className = 'aj-fila';
  const titulo = document.createElement('span');
  titulo.className = 'aj-titulo';
  titulo.textContent = 'Apariencia';
  const grupo = document.createElement('div');
  grupo.className = 'segmentado';
  const botones = new Map<Tema, HTMLButtonElement>();
  const def: [Tema, string, string][] = [['claro', 'Claro', iconoSol(14)], ['oscuro', 'Oscuro', iconoLuna(14)]];
  for (const [tema, texto, icono] of def) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-opcion';
    b.innerHTML = icono;
    b.append(document.createTextNode(texto));
    b.addEventListener('click', () => {
      fijarTema(tema);
      pintar();
    });
    botones.set(tema, b);
    grupo.append(b);
  }
  fila.append(titulo, grupo);
  cont.append(fila);

  const pintar = () => botones.forEach((b, t) => b.setAttribute('aria-pressed', String(t === temaActual())));
  pintar();
  const popover = crearPopover({ boton: opts.boton, zona: opts.centrado ? 'cabecera' : opts.anclado ? 'anclado' : 'dock', anclado: opts.anclado, alinear: opts.centrado ? 'centro' : 'fin', etiqueta: 'Ajustes', contenido: cont, ancho: 'ancho-64', alAbrir: pintar });
  return { anadir: (bloque) => cont.append(bloque), cerrar: () => popover.cerrar() };
}
