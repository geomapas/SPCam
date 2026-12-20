import { puede, puedeAlguno } from '@/domain/permisos';
import { mostrarAviso } from './aviso';
import { hayNavegacion } from './herramientaNavegar';
import { iconoControl, iconoInfo, iconoMira, iconoNavegar, iconoRegla } from './iconos';
import { crearPopover, type Anclaje } from './superficies';

export interface Herramienta {
  id: 'medir' | 'consulta' | 'xyz' | 'control' | 'navegar';
  texto: string;
}

/** Herramientas que se ofrecen en el móvil. «Consulta» e «Ir a XYZ» están definidas pero apagadas por ahora: para volver a ofrecerlas, añadir su id aquí. */
const VISIBLES: ReadonlyArray<Herramienta['id']> = ['medir', 'control', 'navegar'];
/** Tamaño de los iconos (px): los mismos que los de la barra del escritorio: se distinguen sin desentonar con el resto de iconos. */
const TAM_ICONO = 24;

/**
 * Herramientas del mapa en el móvil (de momento «Medir», «Unir puntos» y, solo en Android, «Google Maps»). Para activar una, se pasa su `alPulsar` desde fuera.
 */
/** Medir, Unir puntos y Consulta tienen cada una su permiso; Google Maps e Ir a XYZ están abiertas. */
export function herramientaPermitida(id: string): boolean {
  if (id === 'medir') return puede('usar_herramienta_medir');
  if (id === 'control') return puede('fusionar_controles');
  if (id === 'consulta') return puede('usar_herramienta_consulta');
  return true;
}

/** ¿Hay alguna herramienta con permiso? (si no, no se muestra el botón de Herramientas) */
export const hayHerramientas = (): boolean => puedeAlguno('usar_herramienta_medir', 'usar_herramienta_consulta', 'fusionar_controles');

export function montarPanelHerramientas(opts: {
  boton: HTMLButtonElement;
  alPulsar?: Partial<Record<Herramienta['id'], () => void>>;
  /** Escritorio: abrir pegado a un elemento en vez de sobre el dock */
  anclado?: Anclaje;
}): void {
  const rejilla = document.createElement('div');
  rejilla.className = 'herramientas-grid';
  const def: (Herramienta & { icono: string; color: string })[] = [
    { id: 'medir', texto: 'Medir', icono: iconoRegla(TAM_ICONO), color: 'var(--acento-tinta)' },
    { id: 'control', texto: 'Unir puntos', icono: iconoControl(TAM_ICONO), color: 'var(--ambar-vivo)' },
    { id: 'navegar', texto: 'Google Maps', icono: iconoNavegar(TAM_ICONO), color: 'var(--cielo)' },
    { id: 'consulta', texto: 'Consulta', icono: iconoInfo(TAM_ICONO), color: 'var(--cielo)' },
    { id: 'xyz', texto: 'Ir a XYZ', icono: iconoMira(TAM_ICONO), color: 'var(--ambar-vivo)' },
  ];
  const pop = crearPopover({ boton: opts.boton, zona: opts.anclado ? 'anclado' : 'dock', anclado: opts.anclado, alinear: opts.anclado ? 'inicio' : 'centro', etiqueta: 'Herramientas', contenido: rejilla, ancho: 'ancho-herramientas' });
  for (const h of def.filter((x) => VISIBLES.includes(x.id) && (x.id !== 'navegar' || hayNavegacion()) && herramientaPermitida(x.id))) {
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
