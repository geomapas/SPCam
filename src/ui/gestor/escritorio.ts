import logoSPCam from '@/assets/logo-spcam.png';
import { puede, puedeAlguno, type Permiso } from '@/domain/permisos';
import { hayHerramientas } from '@/ui/shared/panelHerramientas';
import { iconoAjustes, iconoBaseDatos, iconoCapas, iconoFicha, iconoGestion, iconoMapaPlegado, iconoUsuario, iconoUsuarios } from '@/ui/shared/iconos';
import { montarCampana } from './campanaAlertas';
import { crearModuloPaneles, type ModuloPaneles } from './botonesBarra';
import { crearModuloHerramientas, type ModuloHerramientas } from './herramientasMapa';
import { crearPanelLateral, type PanelLateral } from './panelLateral';
import { montarVistaDatos } from './vistaDatos';
import { montarVistaGestion } from './vistaGestion';
import { montarPanelFiltros } from './vistaMapa';

export type Pestana = 'mapa' | 'datos' | 'gestion';

interface DefPestana {
  id: Pestana;
  rotulo: string;
  icono: string;
  /** Basta con tener uno de estos permisos */
  permiso: Permiso[];
}

const PESTANAS: DefPestana[] = [
  { id: 'datos', rotulo: 'Datos', icono: iconoBaseDatos(16), permiso: ['ver_pestana_datos'] },
  { id: 'mapa', rotulo: 'Mapa', icono: iconoMapaPlegado(16), permiso: ['ver_pestana_mapa'] },
  { id: 'gestion', rotulo: 'Gestión', icono: iconoGestion(16), permiso: ['ver_pestana_gestion'] },
];

export interface Escritorio {
  /** Icono del usuario en la barra superior (abre su menú). */
  botonUsuario: HTMLButtonElement;
  /** Rueda de ajustes de la barra superior y el elemento al que se ancla su menú. */
  botonAjustes: HTMLButtonElement;
  anclajeAjustes: HTMLElement;
  /** Herramientas (Medir, Zoom a caja), a la derecha de la barra, en el mismo banner que ajustes y usuario. */
  herramientas: ModuloHerramientas;
  /** Módulo «Capas | Filtros» a la izquierda de la barra, junto al logo (botones y contadores). */
  paneles: ModuloPaneles;
  /** Panel lateral izquierdo (Capas) y derecho (Filtros): se abren con sus botones de la barra. */
  panelCapas: PanelLateral;
  panelFiltros: PanelLateral;
  /** Panel «Técnicos» (recorridos y posiciones): a la izquierda, con la altura de su contenido, en el mismo sitio que Capas (al abrir uno se cierra el otro). */
  panelTecnicos: PanelLateral;
  /** Ficha de un registro: ventana flotante propia, a la derecha, encima de Filtros. Sin botón en la barra (se abre al elegir un registro). */
  panelDetalle: PanelLateral;
  /** Se llama al salir de la pestaña del mapa (p. ej. para cerrar una medición en curso). */
  alSalirDelMapa(fn: () => void): void;
  mostrar(id: Pestana): void;
}

/**
 * Estructura de escritorio del gestor. Barra superior en tres zonas: a la izquierda el logo y el módulo Capas | Técnicos | Filtros;
 * en el centro las pestañas (Datos · Mapa · Gestión; arranca en Mapa); a la derecha un único banner con las herramientas
 * (Medir, Zoom a caja; solo iconos), una separación sutil, los ajustes y el usuario. Capas y Filtros abren paneles flotantes
 * (izquierda y derecha) sobre el mapa; las vistas de datos y gestión lo cubren. Capas, Filtros, las herramientas y los paneles
 * solo se ven en la pestaña Mapa.
 */
export function montarEscritorio(): Escritorio {
  document.body.classList.add('escritorio');

  const barra = document.createElement('header');
  barra.className = 'g-barra';
  barra.innerHTML = `
    <div class="g-barra-izq">
      <div class="g-marca">
        <img class="g-marca-img" src="${logoSPCam}" alt="SPCam" title="Sistema de Prospecciones de Castilla-La Mancha" width="40" height="40" />
        <span class="g-marca-texto">Sistema de Prospecciones<br />de Castilla-La Mancha</span>
      </div>
    </div>
    <div class="g-barra-centro">
      <nav class="segmentado g-tabs" aria-label="Secciones"></nav>
    </div>
    <div class="g-barra-der">
      <div class="segmentado g-grupo">
        <span class="g-sep g-modulo" aria-hidden="true"></span>
        <div class="g-anclaje" id="g-anclaje-alertas"></div>
        <div class="g-anclaje" id="g-anclaje-ajustes">
          <button class="seg-opcion g-tab" id="btn-ajustes" type="button" aria-label="Ajustes" title="Ajustes">${iconoAjustes(16)}</button>
        </div>
        <button class="btn-usuario g-usuario" id="btn-usuario" type="button">${iconoUsuario(16)}</button>
      </div>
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

  // Módulos de la barra (solo visibles en la pestaña Mapa) y paneles laterales acoplados
  const herramientas = crearModuloHerramientas();
  herramientas.elemento.hidden = !hayHerramientas();
  const paneles = crearModuloPaneles();
  const grupo = barra.querySelector<HTMLElement>('.g-grupo')!;
  const separador = grupo.querySelector<HTMLElement>('.g-sep')!;
  separador.hidden = herramientas.elemento.hidden; // sin herramientas no hace falta separar
  grupo.prepend(herramientas.elemento);
  barra.querySelector('.g-barra-izq')!.append(paneles.elemento);
  const panelCapas = crearPanelLateral({ lado: 'izq', titulo: 'Capas', icono: iconoCapas(16), boton: paneles.botonCapas, abierto: false });
  const panelTecnicos = crearPanelLateral({ lado: 'izq', titulo: 'Técnicos', icono: iconoUsuarios(16), boton: paneles.botonTecnicos, clase: 'g-panel-auto', abierto: false });
  // Capas y Técnicos comparten el lado izquierdo: abrir uno cierra el otro
  panelCapas.alCambiar((abierto) => abierto && panelTecnicos.cerrar());
  panelTecnicos.alCambiar((abierto) => abierto && panelCapas.cerrar());
  const panelFiltros = montarPanelFiltros(paneles.botonFiltros); // abierto por defecto, como antes
  const panelDetalle = crearPanelLateral({ lado: 'der', titulo: 'Registro', icono: iconoFicha(16), clase: 'g-panel-detalle', abierto: false });
  const vistaDatos = montarVistaDatos();
  const vistaGestion = montarVistaGestion();
  const vistas: Record<Pestana, HTMLElement[]> = {
    mapa: [panelCapas.elemento, panelTecnicos.elemento, panelFiltros.elemento, panelDetalle.elemento],
    datos: [vistaDatos],
    gestion: [vistaGestion],
  };

  const disponibles = PESTANAS.filter((p) => puedeAlguno(...p.permiso));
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
    window.dispatchEvent(new CustomEvent('spcam:pestana', { detail: id })); // las vistas que cargan datos lo usan para cargar al abrirse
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

  // Campana de alertas (a la izquierda del engranaje): tocar una lleva al control en el mapa y abre su ficha
  if (puede('ver_alertas')) {
    montarCampana(barra.querySelector<HTMLElement>('#g-anclaje-alertas')!, (id) =>
      window.dispatchEvent(new CustomEvent('spcam:abrir-registro', { detail: id })),
    );
  }

  const deHash = location.hash.slice(1) as Pestana;
  // Arranca en el mapa salvo que la dirección pida otra sección (o no haya permiso para el mapa)
  const inicial = disponibles.find((p) => p.id === deHash) ?? disponibles.find((p) => p.id === 'mapa') ?? disponibles[0];
  if (inicial) mostrar(inicial.id);

  return {
    botonUsuario,
    botonAjustes: barra.querySelector<HTMLButtonElement>('#btn-ajustes')!,
    anclajeAjustes: barra.querySelector<HTMLElement>('#g-anclaje-ajustes')!,
    herramientas,
    paneles,
    panelCapas,
    panelFiltros,
    panelTecnicos,
    panelDetalle,
    alSalirDelMapa: (fn) => salidasDelMapa.push(fn),
    mostrar,
  };
}
