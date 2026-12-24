import { resumirRodal } from '@/domain/controles/rodal';
import { crearGestorControles, type GestorControles } from '@/domain/controles';
import { textoAPoligono, type GestorFormularios } from '@/domain/formularios';
import { puede } from '@/domain/permisos';
import { EVENTO_VENTANA, fichaVisibleEnMapa } from '@/domain/ventanaControles';
import { mostrarAviso } from '@/ui/shared/aviso';
import { pedirDatosControl } from '@/ui/shared/confirmarControl';
import { montarCapaControles } from '@/ui/shared/capaControles';
import { montarControl, type HerramientaControl } from '@/ui/shared/herramientaControl';
import { abrirModal } from '@/ui/shared/modal';
import type { MapaApp } from '@/ui/shared/mapa';

const MIN_ENTRE_VUELTAS_MS = 30_000;

/**
 * Controles (polígonos) en el móvil: la herramienta «Unir puntos», los polígonos sobre el mapa y su envío a la nube. Un control se guarda en
 * el dispositivo y sube cuando todas sus fichas ya están en la nube (el servidor no conocería las que faltan).
 */
export function montarControlesMovil(opts: { app: MapaApp; fichas: GestorFormularios }): { herramienta: HerramientaControl; gestor: GestorControles } {
  const { app, fichas } = opts;
  const gestor = crearGestorControles(fichas);

  const capa = montarCapaControles({ mapa: app.map, alPulsar: (id) => void abrirControl(id) });

  /** Las fichas que se pintan ahora (capa encendida y dentro de la ventana de fechas): un control es un punto más y sigue su suerte. */
  async function idsVisibles(): Promise<Set<string>> {
    return new Set((await fichas.listarRegistros()).filter((r) => fichaVisibleEnMapa(r)).map((r) => r.id));
  }

  async function repintar(): Promise<void> {
    const [lista, visibles] = await Promise.all([gestor.listarVigentes(), idsVisibles()]);
    capa.pintar(
      lista
        .filter((c) => c.registros.some((id) => visibles.has(id)))
        .flatMap((c) => {
          const v = textoAPoligono(c.geometria);
          return v
            ? [{ id: c.id, rotulo: c.nombre ?? 'Área', vertices: v, detalle: `${c.registros.length} puntos${c.pendienteNube ? ' · sin enviar' : ''}`, pendiente: c.pendienteNube }]
            : [];
        }),
    );
  }

  const ETIQUETA_ESTADIO: Record<string, string> = { NINFA: 'Ninfa', ADULTO: 'Adulto', COPULA: 'Cópula', HEMBRA_GRAVIDA: 'Hembra grávida', RODAL_PUESTA: 'Rodal de puesta' };

  /** Etiquetas de las especies de ortópteros, de las definiciones de formulario guardadas en el dispositivo. */
  async function etiquetasEspecies(): Promise<Map<string, string>> {
    const m = new Map<string, string>();
    for (const f of await fichas.listarFormularios()) {
      const cat = (f.definicion as unknown as { catalogos?: Record<string, { opciones?: Array<{ codigo: string; etiqueta?: string }> }> }).catalogos?.['SALTAMONTES_ESPECIE'];
      for (const o of cat?.opciones ?? []) m.set(o.codigo, o.etiqueta ?? o.codigo);
    }
    return m;
  }

  async function abrirControl(id: string): Promise<void> {
    const c = (await gestor.listarVigentes()).find((x) => x.id === id);
    if (!c) return;
    const cont = document.createElement('div');
    const ids = new Set(c.registros);
    const suyas = (await fichas.listarRegistros()).filter((r) => ids.has(r.id));
    const sinEnviar = suyas.filter((r) => r.pendienteNube || !r.enviado_en).length;
    const estado =
      c.error_envio ??
      (!c.pendienteNube
        ? 'Enviado a la nube.'
        : sinEnviar > 0
          ? `Esperando a que se envíen ${sinEnviar} ${sinEnviar === 1 ? 'ficha' : 'fichas'} del área (se envía solo cuando todas están en la nube).`
          : 'Aún no se ha enviado a la nube.');
    const resumen = resumirRodal(suyas);
    const etiquetas = await etiquetasEspecies();
    const n = (x: number, d = 0): string => x.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
    const lineas = [
      `${c.registros.length} puntos · ${n(resumen.animales)} individuos · ${n(resumen.densidad, 3)} ind/m²`,
      ...resumen.especies.map(
        (e) =>
          `${etiquetas.get(e.especie) ?? e.especie}: ${n(e.animales)} ind. en ${e.puntos} ${e.puntos === 1 ? 'punto' : 'puntos'} · ${n(e.densidad, 3)} ind/m²` +
          (e.estadios.length ? ` (${e.estadios.map((s) => `${ETIQUETA_ESTADIO[s.estadio] ?? s.estadio} ${n(s.animales)}`).join(', ')})` : ''),
      ),
      ...(c.observaciones ? [`Observaciones: ${c.observaciones}`] : []),
      estado,
    ];
    for (const t of lineas) {
      const p = document.createElement('p');
      p.className = 'nota';
      p.textContent = t;
      cont.append(p);
    }
    abrirModal({
      etiqueta: 'Área',
      titulo: c.nombre ?? 'Área',
      contenido: cont,
      botones: [
        { texto: 'Cerrar', clase: 'suave' },
        ...(c.pendienteNube
          ? [
              {
                texto: 'Reintentar envío',
                clase: 'acento' as const,
                alPulsar: async (cerrar: () => void) => {
                  const r = await gestor.enviarPendientes({ forzar: true });
                  mostrarAviso(
                    r.enviados > 0
                      ? 'Área enviada a la nube.'
                      : r.sinConexion
                        ? (r.mensaje ?? 'Sin conexión con el servidor.')
                        : r.esperando > 0
                          ? 'Aún hay fichas del área sin enviar.'
                          : (r.mensaje ?? 'El servidor no aceptó el área.'),
                    r.enviados > 0 ? undefined : 'error',
                  );
                  cerrar();
                },
              },
            ]
          : []),
        {
          texto: 'Deshacer área',
          clase: 'coral',
          alPulsar: async (cerrar) => {
            await gestor.deshacer(id);
            mostrarAviso('Área deshecha: los puntos vuelven a estar sueltos.');
            cerrar();
          },
        },
      ],
    });
  }

  const herramienta = montarControl({
    app,
    // Solo se pueden unir los puntos que se ven en el mapa
    puntos: async () => {
      const visibles = await idsVisibles();
      return (await gestor.puntosUnibles()).filter((p) => visibles.has(p.id));
    },
    alGuardar: async (contorno) => {
      const r = await pedirDatosControl(contorno);
      if (!r) return false;
      await gestor.crear({ nombre: r.nombre, observaciones: r.observaciones, geometria: contorno.geometria, registros: r.ids });
      mostrarAviso(`Área creada con ${r.ids.length} puntos.`);
      void enviar(true);
      return true;
    },
  });

  // ── Envío ──
  let ultima = 0;
  async function enviar(forzar: boolean): Promise<void> {
    if (!gestor.nubeDisponible || !puede('fusionar_controles')) return;
    if (!forzar && Date.now() - ultima < MIN_ENTRE_VUELTAS_MS) return;
    try {
      if ((await gestor.pendientes()).length === 0) return;
      const r = await gestor.enviarPendientes();
      if (r.esperando === 0) ultima = Date.now(); // si espera a sus fichas, que la próxima ficha enviada vuelva a intentarlo enseguida
      if (r.rechazados > 0) mostrarAviso('El servidor no aceptó alguna área. Pulsa sobre ella para deshacerlo y vuelve a crearlo.', 'error');
    } catch {
      /* se reintentará en la próxima vuelta */
    }
  }
  gestor.suscribir(() => void repintar());
  fichas.suscribir(() => void repintar()); // una ficha nueva o enviada puede hacer visible un control
  window.addEventListener(EVENTO_VENTANA, () => void repintar());
  // Cuando una ficha llega a la nube, quizá ya puede subir el control que la espera
  fichas.suscribir(() => void enviar(false));
  window.addEventListener('online', () => void enviar(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void enviar(false);
  });
  void repintar();
  void enviar(true);

  return { herramienta, gestor };
}
