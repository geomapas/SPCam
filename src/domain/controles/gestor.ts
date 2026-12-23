import { sirveParaRodal } from './rodal';
import { ErrorEnvio } from '@/domain/formularios/gestor';
import { idControl, nuevoUid } from '@/domain/formularios/motor';
import type { RegistroLocal } from '@/domain/formularios/tipos';
import type { ControlLocal, PuntoUnible } from './tipos';

/** Lo que el gestor necesita del dispositivo (implementado en data/local/controles.ts). */
export interface AlmacenControles {
  listar(): Promise<ControlLocal[]>;
  guardar(c: ControlLocal): Promise<void>;
  borrar(id: string): Promise<void>;
}

/** Adónde se envían los controles (implementado en data/api/controlesApi.ts). Lanza ErrorEnvio si no se pudo. */
export interface DestinoControles {
  readonly disponible: boolean;
  guardar(id: string, cuerpo: { nombre: string | null; observaciones?: string | null; geometria: unknown; registros: string[] }): Promise<void>;
  /** Deshace el control en la nube (si ya no existe, también vale). */
  borrar(id: string): Promise<void>;
}

/** Las fichas del dispositivo (las de GestorFormularios): de ahí salen los puntos unibles y se sabe cuáles ya están en la nube. */
export interface OrigenFichas {
  listarRegistros(): Promise<RegistroLocal[]>;
}

export interface ResultadoEnvioControles {
  enviados: number;
  deshechos: number;
  /** Rechazados por el servidor (no se reintentan solos). */
  rechazados: number;
  /** Controles que esperan a que sus fichas lleguen a la nube. */
  esperando: number;
  sinConexion: boolean;
  mensaje: string | null;
}

/**
 * Controles (polígonos) creados en el dispositivo. Cualquiera puede unir sus puntos; la unión se guarda aquí y sube a la nube
 * cuando TODAS sus fichas ya están en ella (si no, el servidor no las conocería). Deshacer un control ya enviado se comunica igual.
 */
export class GestorControles {
  constructor(
    private readonly almacen: AlmacenControles,
    private readonly destino: DestinoControles,
    private readonly fichas: OrigenFichas,
  ) {}

  private readonly oyentes = new Set<() => void>();
  suscribir(f: () => void): () => void {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  }
  private avisar(): void {
    for (const f of this.oyentes) f();
  }

  get nubeDisponible(): boolean {
    return this.destino.disponible;
  }

  /** Controles vigentes (sin los deshechos), los más recientes primero. */
  async listarVigentes(): Promise<ControlLocal[]> {
    return (await this.almacen.listar()).filter((c) => !c.deshecho).sort((a, b) => b.creado - a.creado);
  }

  /** Los puntos del dispositivo con posición, con su estado respecto a los controles. */
  async puntosUnibles(): Promise<PuntoUnible[]> {
    const [registros, controles] = await Promise.all([this.fichas.listarRegistros(), this.listarVigentes()]);
    const enControl = new Set(controles.flatMap((c) => c.registros));
    const salida: PuntoUnible[] = [];
    for (const r of registros) {
      if (r.lat === null || r.lon === null) continue;
      if (!sirveParaRodal(r)) continue; // solo puntos con ortópteros (y densidad suficiente)
      salida.push({
        id: r.id,
        lat: r.lat,
        lon: r.lon,
        etiqueta: r.nombre_punto || idControl(r),
        fecha: r.fecha_hora,
        estado: enControl.has(r.id) ? 'EN_CONTROL' : r.estado === 'BORRADOR' ? 'NO_ENVIABLE' : 'LIBRE',
      });
    }
    return salida;
  }

  /** Crea un control con los puntos dados. Lanza Error si no se puede (menos de 2 puntos o alguno ya está en otro control). */
  async crear(datos: { nombre: string | null; observaciones?: string | null; geometria: string; registros: string[] }): Promise<ControlLocal> {
    const ids = [...new Set(datos.registros)];
    if (ids.length < 2) throw new Error('Un control necesita al menos 2 puntos.');
    const ocupados = new Set((await this.listarVigentes()).flatMap((c) => c.registros));
    if (ids.some((id) => ocupados.has(id))) throw new Error('Algún punto ya está en otro control.');
    const c: ControlLocal = {
      id: nuevoUid(),
      nombre: datos.nombre?.trim() || null,
      observaciones: datos.observaciones?.trim() || null,
      geometria: datos.geometria,
      registros: ids,
      creado: Date.now(),
      pendienteNube: true,
      enviado_en: null,
      error_envio: null,
    };
    await this.almacen.guardar(c);
    this.avisar();
    return c;
  }

  /** Deshace el control: los puntos quedan libres. Si ya estaba en la nube, se anota para comunicarlo; si no, se borra sin más. */
  async deshacer(id: string): Promise<void> {
    const todos = await this.almacen.listar();
    const c = todos.find((x) => x.id === id);
    if (!c) return;
    if (c.enviado_en) await this.almacen.guardar({ ...c, deshecho: true, pendienteNube: true, error_envio: null });
    else await this.almacen.borrar(id);
    this.avisar();
    if (c.enviado_en && this.destino.disponible) void this.enviarPendientes({ forzar: true }).catch(() => undefined);
  }

  async pendientes(): Promise<ControlLocal[]> {
    return (await this.almacen.listar()).filter((c) => c.pendienteNube);
  }

  private enviando: Promise<ResultadoEnvioControles> | null = null;

  /** Una ronda de envío (una a la vez). Los rechazados por el servidor no se reintentan solos salvo `forzar`. */
  enviarPendientes(opciones: { forzar?: boolean } = {}): Promise<ResultadoEnvioControles> {
    if (this.enviando) return this.enviando;
    const tarea = this.ronda(opciones.forzar === true).finally(() => {
      this.enviando = null;
      this.avisar();
    });
    this.enviando = tarea;
    return tarea;
  }

  private async ronda(forzar: boolean): Promise<ResultadoEnvioControles> {
    const res: ResultadoEnvioControles = { enviados: 0, deshechos: 0, rechazados: 0, esperando: 0, sinConexion: false, mensaje: null };
    if (!this.destino.disponible) return res;
    const registros = new Map((await this.fichas.listarRegistros()).map((r) => [r.id, r]));

    for (const c of (await this.pendientes()).sort((a, b) => a.creado - b.creado)) {
      if (!forzar && c.error_envio) continue;

      // Deshacer uno que ya estaba en la nube
      if (c.deshecho) {
        try {
          await this.destino.borrar(c.id);
        } catch (e) {
          if (e instanceof ErrorEnvio && e.reintentable) {
            res.sinConexion = true;
            res.mensaje = e.message;
            return res;
          }
          res.rechazados++;
          res.mensaje = 'El servidor no permitió deshacer un control.';
        }
        await this.almacen.borrar(c.id);
        res.deshechos++;
        continue;
      }

      // Si se borró alguna ficha del dispositivo, el control sigue con las que quedan; con menos de 2 deja de tener sentido
      const vivos = c.registros.filter((id) => registros.has(id));
      if (vivos.length < 2) {
        if (c.enviado_en) await this.almacen.guardar({ ...c, deshecho: true, pendienteNube: true });
        else await this.almacen.borrar(c.id);
        continue;
      }
      // Todas sus fichas deben estar ya en la nube
      if (vivos.some((id) => registros.get(id)!.pendienteNube || !registros.get(id)!.enviado_en)) {
        res.esperando++;
        continue;
      }
      const instantanea = vivos.length === c.registros.length ? c : { ...c, registros: vivos };
      try {
        await this.destino.guardar(c.id, { nombre: c.nombre, observaciones: c.observaciones ?? null, geometria: JSON.parse(c.geometria) as unknown, registros: vivos });
      } catch (e) {
        const mensaje = e instanceof ErrorEnvio ? e.message : 'No se pudo enviar el control.';
        res.mensaje = mensaje;
        if (e instanceof ErrorEnvio && e.reintentable) {
          res.sinConexion = true;
          return res;
        }
        await this.almacen.guardar({ ...instantanea, error_envio: mensaje });
        res.rechazados++;
        continue;
      }
      await this.almacen.guardar({ ...instantanea, pendienteNube: false, enviado_en: Date.now(), error_envio: null });
      res.enviados++;
    }
    return res;
  }
}
