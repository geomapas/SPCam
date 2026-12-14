import { mostrarAviso } from './aviso';
import { iconoControl, iconoInfo, iconoMira, iconoRegla } from './iconos';
import { crearPopover, type Anclaje } from './superficies';

export interface Herramienta {
  id: 'medir' | 'consulta' | 'xyz' | 'control';
  texto: string;
}

/**
 * Herramientas del mapa (las tres del diseño de referencia). Todavía no tienen función: al pulsar una avisan
 * de ello. Para activar una, se pasa su `alPulsar` desde fuera y se retira el aviso.
 */
export function montarPanelHerramientas(opts: {
  boton: HTMLButtonElement;
  alPulsar?: Partial<Record<Herramienta['id'], () => void>>;
  /** Escritorio: abrir pegado a un elemento en vez de sobre el dock */
  anclado?: Anclaje;
}): void {
  const rejilla = document.createElement('div');
  rejilla.className = 'herramientas-grid';
  const def: (Herramienta & { icono: string; color: string })[] = [
    { id: 'medir', texto: 'Medir', icono: iconoRegla(16), color: 'var(--acento-tinta)' },
    { id: 'control', texto: 'Unir puntos', icono: iconoControl(16), color: 'var(--ambar-vivo)' },
    { id: 'consulta', texto: 'Consulta', icono: iconoInfo(16), color: 'var(--cielo)' },
    { id: 'xyz', texto: 'Ir a XYZ', icono: iconoMira(16), color: 'var(--ambar-vivo)' },
  ];
  const pop = crearPopover({ boton: opts.boton, zona: opts.anclado ? 'anclado' : 'dock', anclado: opts.anclado, alinear: opts.anclado ? 'inicio' : 'centro', etiqueta: 'Herramientas', contenido: rejilla, ancho: 'ancho-herramientas' });
  for (const h of def) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'herramienta';
    b.innerHTML = `<span style="display:inline-flex;color:${h.color}">${h.icono}</span>`;
    b.append(Object.assign(document.createElement('span'), { className: 'herramienta-texto', textContent: h.texto }));
    b.addEventListener('click', () => {
      pop.cerrar();
      const accion = opts.alPulsar?.[h.id];
      if (accion) accion();
      else mostrarAviso(`${h.texto}: llegará en un próximo paso.`);
    });
    rejilla.append(b);
  }
}
