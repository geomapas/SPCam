import { puede, type Permiso } from '@/domain/permisos';
import { iconoAjustes, iconoBaseDatos, iconoGestion, iconoLogo, iconoMapaPlegado, iconoUsuario } from '@/ui/shared/iconos';
import { montarVistaDatos } from './vistaDatos';
import { montarVistaGestion } from './vistaGestion';
import { montarVistaMapa } from './vistaMapa';

export type Pestana = 'mapa' | 'datos' | 'gestion';

interface DefPestana {
  id: Pestana;
  rotulo: string;
  icono: string;
  permiso: Permiso;
}

const PESTANAS: DefPestana[] = [
  { id: 'mapa', rotulo: 'Mapa', icono: iconoMapaPlegado(16), permiso: 'ver_pestana_mapa' },
  { id: 'datos', rotulo: 'Base de datos', icono: iconoBaseDatos(16), permiso: 'ver_pestana_datos' },
  { id: 'gestion', rotulo: 'Gestión', icono: iconoGestion(16), permiso: 'ver_pestana_gestion' },
];

export interface Escritorio {
  /** Icono del usuario en la barra superior (abre su menú). */
  botonUsuario: HTMLButtonElement;
  /** Rueda de ajustes de la barra superior y el elemento al que se ancla su menú. */
  botonAjustes: HTMLButtonElement;
  anclajeAjustes: HTMLElement;
  /** Panel de filtros de la derecha del mapa. */
  filtros: {
    readonly abierto: boolean;
    alternar(): void;
    /** Para pintar el estado del botón «Filtros» cuando se abre o se cierra el panel. */
    alCambiar(fn: (abierto: boolean) => void): void;
  };
  /** Se llama al salir de la pestaña del mapa (p. ej. para cerrar una medición en curso). */
  alSalirDelMapa(fn: () => void): void;
  mostrar(id: Pestana): void;
}

/**
 * Estructura de escritorio del gestor: barra superior con las pestañas (Mapa · Base de datos · Gestión),
 * panel de filtros a la derecha del mapa, y las vistas de datos y gestión que lo cubren.
 * El mapa y su interfaz flotante (dock, capas, herramientas) se quedan como están y ocupan la zona libre.
 */
export function montarEscritorio(): Escritorio {
  document.body.classList.add('escritorio');

  const barra = document.createElement('header');
  barra.className = 'g-barra';
  barra.innerHTML = `
    <div class="logo">
      <div class="logo-icono">${iconoLogo(16)}</div>
      <span class="logo-texto"><span class="sp">SP</span>Cam</span>
      <span class="logo-sub">Gestor</span>
    </div>
    <nav class="segmentado g-tabs" aria-label="Secciones"></nav>
    <div class="g-barra-der">
      <div class="g-anclaje" id="g-anclaje-ajustes">
        <button class="btn-icono" id="btn-ajustes" type="button" aria-label="Ajustes" title="Ajustes">${iconoAjustes(18)}</button>
      </div>
      <button class="btn-usuario g-usuario" id="btn-usuario" type="button">${iconoUsuario(16)}</button>
    </div>`;
  document.body.prepend(barra);

  // El icono de usuario indica la conexión: verde = en línea, coral = sin conexión
  const botonUsuario = barra.querySelector<HTMLButtonElement>('#btn-usuario')!;
  const pintarRed = () => {
    const online = navigator.onLine;
    botonUsuario.classList.toggle('en-linea', online);
    botonUsuario.classList.toggle('sin-conexion', !online);
    const texto = online ? 'en línea' : 'sin conexión';
    botonUsuario.title = `Usuario (${texto})`;
    botonUsuario.setAttribute('aria-label', `Usuario: ${texto}`);
  };
  pintarRed();
  window.addEventListener('online', pintarRed);
  window.addEventListener('offline', pintarRed);

  // Panel de filtros: abierto por defecto; el botón «Filtros» del mapa lo abre y lo cierra
  const observadores: Array<(abierto: boolean) => void> = [];
  const filtros = {
    get abierto() {
      return !document.body.classList.contains('sin-filtros');
    },
    alternar() {
      const abierto = document.body.classList.toggle('sin-filtros') === false;
      observadores.forEach((fn) => fn(abierto));
    },
    alCambiar(fn: (abierto: boolean) => void) {
      observadores.push(fn);
      fn(filtros.abierto);
    },
  };
  const vistaMapa = montarVistaMapa({ alCerrar: () => filtros.alternar() });
  const vistaDatos = montarVistaDatos();
  const vistaGestion = montarVistaGestion();
  const vistas: Record<Pestana, HTMLElement[]> = {
    mapa: [vistaMapa.panel],
    datos: [vistaDatos],
    gestion: [vistaGestion],
  };

  const disponibles = PESTANAS.filter((p) => puede(p.permiso));
  const tabs = barra.querySelector<HTMLElement>('.g-tabs')!;
  const botones = new Map<Pestana, HTMLButtonElement>();
  const salidasDelMapa: Array<() => void> = [];
  let actual: Pestana | null = null;

  const mostrar = (id: Pestana): void => {
    if (!disponibles.some((p) => p.id === id)) return;
    if (actual === 'mapa' && id !== 'mapa') salidasDelMapa.forEach((fn) => fn());
    actual = id;
    document.body.classList.toggle('vista-mapa', id === 'mapa');
    for (const [clave, els] of Object.entries(vistas) as [Pestana, HTMLElement[]][]) {
      for (const el of els) el.hidden = clave !== id;
    }
    for (const [clave, b] of botones) b.setAttribute('aria-pressed', String(clave === id));
    try {
      history.replaceState(null, '', `#${id}`);
    } catch {
      /* sin historial: no pasa nada */
    }
  };

  for (const p of disponibles) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-opcion g-tab';
    b.innerHTML = `${p.icono}<span>${p.rotulo}</span>`;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => mostrar(p.id));
    tabs.append(b);
    botones.set(p.id, b);
  }

  const deHash = location.hash.slice(1) as Pestana;
  const inicial = disponibles.find((p) => p.id === deHash) ?? disponibles[0];
  if (inicial) mostrar(inicial.id);

  return {
    botonUsuario,
    botonAjustes: barra.querySelector<HTMLButtonElement>('#btn-ajustes')!,
    anclajeAjustes: barra.querySelector<HTMLElement>('#g-anclaje-ajustes')!,
    filtros,
    alSalirDelMapa: (fn) => salidasDelMapa.push(fn),
    mostrar,
  };
}
