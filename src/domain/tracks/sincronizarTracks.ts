import { ErrorApi } from '@/data/api/cliente';
import type { CuerpoTrack } from '@/data/api/seguimientoApi';
import type { TrackRecord } from '@/domain/types';
import { nombreRecorrido } from './gpx';

export interface DepsSincTracks {
  /** Tracks finalizados con GPX que aún no se han subido */
  pendientes(): Promise<TrackRecord[]>;
  leerGpx(path: string): Promise<string>;
  subir(id: string, cuerpo: CuerpoTrack): Promise<unknown>;
  guardar(reg: TrackRecord): Promise<void>;
  ahora(): number;
}

/**
 * Sube a la nube los recorridos cerrados. Se lanza al cerrar un recorrido, al abrir la app,
 * al recuperar la conexión y al volver a la app; lo que no se pueda subir queda pendiente.
 */
export class SincronizadorTracks {
  private enCurso: Promise<number> | null = null;
  constructor(private readonly deps: DepsSincTracks) {}

  /** Devuelve cuántos tracks se subieron. Nunca lanza: un fallo de red deja el resto pendiente. */
  sincronizar(): Promise<number> {
    this.enCurso ??= this.vuelta().finally(() => (this.enCurso = null));
    return this.enCurso;
  }

  private async vuelta(): Promise<number> {
    let subidos = 0;
    let pendientes: TrackRecord[];
    try {
      pendientes = await this.deps.pendientes();
    } catch {
      return 0;
    }
    for (const reg of pendientes) {
      if (!reg.gpxPath) continue;
      try {
        const gpx = await this.deps.leerGpx(reg.gpxPath);
        await this.deps.subir(reg.id, {
          nombre: reg.nombre ?? nombreRecorrido(reg.startedAt),
          inicio: new Date(reg.startedAt).toISOString(),
          fin: reg.endedAt ? new Date(reg.endedAt).toISOString() : null,
          distancia_m: reg.lengthM,
          gpx,
        });
        await this.deps.guardar({ ...reg, subidoEn: this.deps.ahora() });
        subidos++;
      } catch (e) {
        // 400/404: el servidor lo rechaza y reintentar no sirve; cualquier otro fallo (red, sesión…) se reintentará
        if (e instanceof ErrorApi && (e.status === 400 || e.status === 404)) {
          await this.deps.guardar({ ...reg, rechazado: true }).catch(() => undefined);
          continue;
        }
        break;
      }
    }
    return subidos;
  }
}
