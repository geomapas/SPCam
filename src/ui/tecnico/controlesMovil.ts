import { crearGestorControles, type GestorControles } from '@/domain/controles';
import { textoAPoligono, type GestorFormularios } from '@/domain/formularios';
import { puede } from '@/domain/permisos';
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

  async function repintar(): Promise<void> {
    const lista = await gestor.listarVigentes();
    capa.pintar(
      lista.flatMap((c) => {
        const v = textoAPoligono(c.geometria);
        return v
          ? [{ id: c.id, rotulo: c.nombre ?? 'Control', vertices: v, detalle: `${c.registros.length} puntos${c.pendienteNube ? ' · sin enviar' : ''}`, pendiente: c.pendienteNube }]
          : [];
      }),
    );
  }

  async function abrirControl(id: string): Promise<void> {
    const c = (await gestor.listarVigentes()).find((x) => x.id === id);
    if (!c) return;
    const cont = document.createElement('div');
    const estado = c.error_envio ?? (c.pendienteNube ? 'Aún no se ha enviado a la nube.' : 'Enviado a la nube.');
    for (const t of [`${c.registros.length} puntos unidos.`, estado]) {
      const p = document.createElement('p');
      p.className = 'nota';
      p.textContent = t;
      cont.append(p);
    }
    abrirModal({
      etiqueta: 'Control',
      titulo: c.nombre ?? 'Control',
      contenido: cont,
      botones: [
        { texto: 'Cerrar', clase: 'suave' },
        {
          texto: 'Deshacer unión',
          clase: 'coral',
          alPulsar: async (cerrar) => {
            await gestor.deshacer(id);
            mostrarAviso('Unión deshecha: los puntos vuelven a estar sueltos.');
            cerrar();
          },
        },
      ],
    });
  }

  const herramienta = montarControl({
    app,
    puntos: () => gestor.puntosUnibles(),
    alGuardar: async (contorno) => {
      const r = await pedirDatosControl(contorno);
      if (!r) return false;
      await gestor.crear({ nombre: r.nombre, geometria: contorno.geometria, registros: r.ids });
      mostrarAviso(`Control creado con ${r.ids.length} puntos.`);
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
      if (r.rechazados > 0) mostrarAviso('El servidor no aceptó algún control. Pulsa sobre él para deshacerlo y vuelve a crearlo.', 'error');
    } catch {
      /* se reintentará en la próxima vuelta */
    }
  }
  gestor.suscribir(() => void repintar());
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
