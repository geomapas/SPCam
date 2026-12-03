import type { GestorProyecto } from '@/domain/capas';
import { mostrarAviso } from './aviso';

const MIN_ENTRE_VUELTAS_MS = 30_000;

/**
 * Mantiene las capas del proyecto al día con la nube sin que el usuario haga nada:
 * al abrir la app, al recuperar la conexión y al volver a ella desde otra aplicación.
 * Las capas nuevas aparecen solas en el mapa; solo se avisa cuando se baja alguna.
 */
export function montarSincronizacionAuto(proyecto: GestorProyecto): void {
  if (!proyecto.nubeDisponible) return;

  proyecto.alSincronizar((r) => {
    if (r.descargadas > 0) {
      mostrarAviso(r.descargadas === 1 ? 'Se ha descargado 1 capa de la nube.' : `Se han descargado ${r.descargadas} capas de la nube.`);
    }
  });

  let ultima = 0;
  const lanzar = (forzar: boolean): void => {
    if (!forzar && Date.now() - ultima < MIN_ENTRE_VUELTAS_MS) return;
    ultima = Date.now();
    void proyecto.sincronizarTodo();
  };

  window.addEventListener('online', () => lanzar(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') lanzar(false);
  });
  lanzar(true);
}
