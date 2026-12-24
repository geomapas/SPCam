import { controlesDisponibles, crearControlNube, deshacerControlNube, listarControles } from '@/data/api/controlesApi';
import type { ResumenRegistro, OpcionesFiltro } from '@/data/api/lecturaApi';
import type { ControlNube, PuntoUnible } from '@/domain/controles/tipos';
import { nuevoUid, textoAPoligono } from '@/domain/formularios';
import { etiquetaRegistro } from '@/domain/formularios/detalle';
import { mostrarAviso } from '@/ui/shared/aviso';
import { controlesVisibles, EVENTO_VENTANA } from '@/domain/ventanaControles';
import { montarCapaControles } from '@/ui/shared/capaControles';
import { pedirDatosControl } from '@/ui/shared/confirmarControl';
import { montarControl, type HerramientaControl } from '@/ui/shared/herramientaControl';
import type { MapaApp } from '@/ui/shared/mapa';
import { abrirModal } from '@/ui/shared/modal';
import { resumenEnUnaLinea, tablaEspecies } from './resumenControl';

/**
 * Controles (polígonos) en la web del gestor: herramienta «Control» de la barra, polígonos sobre el mapa y, al pulsar uno, su resumen
 * (densidad por especie) con «Deshacer unión». Se hace en línea: crear o deshacer llama a la API y avisa a las demás vistas
 * con «spcam:controles-cambiados».
 */
export function montarControlesWeb(opts: {
  app: MapaApp;
  /** Los registros que se ven ahora en el mapa (con los filtros puestos). */
  registros: () => ResumenRegistro[];
  /** El filtro «Mostrar» está en «Puntos»: las áreas no se pintan. */
  soloPuntos: () => boolean;
  opciones: () => OpcionesFiltro;
  alCambiar: (activa: boolean) => void;
}): { herramienta: HerramientaControl; recargar(): Promise<void>; irA(id: string): void } {
  const { app } = opts;
  let controles: ControlNube[] = [];

  const etiquetaEspecie = (codigo: string): string => opts.opciones().especies.find((e) => e.clave === `especie:${codigo}`)?.etiqueta ?? codigo;

  const capa = montarCapaControles({ mapa: app.map, alPulsar: (id) => abrirControl(id) });

  /** Un control que se pidió ver desde otra pestaña se pinta aunque caiga fuera de la ventana de fechas. */
  const forzados = new Set<string>();
  /**
   * Un control cuenta como un punto más: se pinta si la capa «Controles / Prospecciones» está encendida y alguno de sus puntos
   * pasa los filtros y la ventana de fechas (lo que ve el mapa ahora).
   */
  function pintar(): void {
    if (!controlesVisibles() || opts.soloPuntos()) {
      capa.pintar([]);
      return;
    }
    const vistos = new Set(opts.registros().map((r) => r.id));
    capa.pintar(
      controles
        .filter((c) => forzados.has(c.id) || c.registros.some((id) => vistos.has(id)))
        .flatMap((c) => {
          const v = textoAPoligono(JSON.stringify(c.geometria));
          return v ? [{ id: c.id, rotulo: c.nombre ?? 'Área', vertices: v, detalle: resumenEnUnaLinea(c) }] : [];
        }),
    );
  }

  async function recargar(): Promise<void> {
    if (!controlesDisponibles) return;
    try {
      controles = await listarControles();
      pintar();
    } catch {
      /* sin conexión o sin permiso: el mapa sigue sin polígonos */
    }
  }

  function abrirControl(id: string): void {
    const c = controles.find((x) => x.id === id);
    if (!c) return;
    const cont = document.createElement('div');
    cont.className = 'control-detalle';
    const p = (t: string): HTMLElement => Object.assign(document.createElement('p'), { className: 'nota', textContent: t });
    // Lo primero: los puntos (ids) que forman el área
    const porId = new Map(opts.registros().map((r) => [r.id, etiquetaRegistro(r)] as const));
    const deApi = new Map((c.puntos ?? []).map((x) => [x.id, x.nombre] as const));
    const puntosTxt = c.registros.map((id) => deApi.get(id) ?? porId.get(id) ?? id.slice(0, 8).toUpperCase());
    const lp = document.createElement('p');
    lp.className = 'control-puntos';
    lp.append(Object.assign(document.createElement('strong'), { textContent: `Puntos (${puntosTxt.length}): ` }), puntosTxt.join(', '));
    cont.append(lp);
    cont.append(
      p(`${resumenEnUnaLinea(c)}. Creado por ${c.creado_por_nombre} el ${new Date(c.creado_en).toLocaleDateString('es-ES')}.`),
      tablaEspecies(c.resumen, etiquetaEspecie),
    );
    if (c.resumen.otros_grupos.length > 0) cont.append(p(`Otras especies observadas en algún punto: ${c.resumen.otros_grupos.join(', ')}.`));
    if (c.observaciones) cont.append(p(`Observaciones: ${c.observaciones}`));
    if (c.parcial) cont.append(p('Esta área tiene puntos de otros técnicos que no ves: el resumen solo cuenta los tuyos.'));
    abrirModal({
      etiqueta: 'Área',
      titulo: c.nombre ?? 'Área',
      ancha: true,
      contenido: cont,
      botones: [
        { texto: 'Cerrar', clase: 'suave' },
        {
          texto: 'Deshacer área',
          clase: 'coral',
          alPulsar: async (cerrar) => {
            try {
              await deshacerControlNube(id);
              mostrarAviso('Área deshecha: los puntos vuelven a estar sueltos.');
              cerrar();
              await recargar();
              window.dispatchEvent(new CustomEvent('spcam:controles-cambiados'));
            } catch (e) {
              mostrarAviso(e instanceof Error ? e.message : 'No se pudo deshacer.', 'error');
            }
          },
        },
      ],
    });
  }

  const puntos = async (): Promise<PuntoUnible[]> => {
    await recargar(); // el estado de cada punto debe ser el de ahora
    const enControl = new Set(controles.flatMap((c) => c.registros));
    return opts
      .registros()
      .filter((r) => r.lat !== null && r.lon !== null)
      .map((r) => ({
        id: r.id,
        lat: r.lat as number,
        lon: r.lon as number,
        etiqueta: etiquetaRegistro(r),
        fecha: Date.parse(r.fecha_hora),
        estado: enControl.has(r.id) ? 'EN_CONTROL' : r.estado === 'BORRADOR' ? 'NO_ENVIABLE' : 'LIBRE',
      }));
  };

  const herramienta = montarControl({
    app,
    puntos,
    valorEnBarra: true,
    alCambiar: opts.alCambiar,
    alGuardar: async (contorno) => {
      const r = await pedirDatosControl(contorno);
      if (!r) return false;
      try {
        await crearControlNube(nuevoUid(), { nombre: r.nombre, observaciones: r.observaciones, geometria: JSON.parse(contorno.geometria) as unknown, registros: r.ids });
      } catch (e) {
        mostrarAviso(e instanceof Error ? e.message : 'No se pudo crear el área.', 'error');
        return false; // el contorno sigue abierto para reintentar
      }
      mostrarAviso(`Área creada con ${r.ids.length} puntos.`);
      await recargar();
      window.dispatchEvent(new CustomEvent('spcam:controles-cambiados'));
      return true;
    },
  });

  const repintarTodo = (): void => {
    forzados.clear();
    pintar();
  };
  window.addEventListener('spcam:registros-visibles', repintarTodo);
  window.addEventListener(EVENTO_VENTANA, repintarTodo);
  window.addEventListener('spcam:registros-cambiados', () => void recargar());
  window.addEventListener('spcam:controles-cambiados', () => void recargar());
  void recargar();
  return {
    herramienta,
    recargar,
    irA: (id) => {
      if (!controlesVisibles()) return; // capa apagada
      if (!forzados.has(id)) {
        forzados.add(id);
        pintar();
      }
      capa.irA(id);
    },
  };
}
