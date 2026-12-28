import { CARPETA_TRACKS, GPS } from '@/config';
import { anexar, borrarArchivo, crearArchivo, escribirTexto, existe, leerTexto } from '@/data/files/trackFiles';
import { iniciarGps, type GpsError, type GpsSession } from '@/data/gps/backgroundGps';
import { db } from '@/data/local/db';
import { esMio } from '@/data/local/propietario';
import type { TrackPoint, TrackRecord } from '@/domain/types';
import { distanciaM, longitudM } from './geo';
import { codigoFormulario, nombreTrackDia } from '@/domain/nombres';
import { usuarioActual } from '@/domain/sesion';
import { aGpx, leerJsonl, nombreRecorrido } from './gpx';

export type EstadoGrabacion = 'inactivo' | 'grabando';

/** Hora a la que se cierran solos los recorridos que sigan abiertos (por si el técnico se olvida). */
export const CIERRE_AUTOMATICO = { hora: 23, minuto: 59 };

/** Foto del estado actual: lo que la interfaz necesita para pintarse. */
export interface Instantanea {
  estado: EstadoGrabacion;
  registro: TrackRecord | null;
  ultimo: TrackPoint | null;
}

export interface RecorderEvents {
  punto?: (p: TrackPoint, estado: TrackRecord) => void;
  error?: (e: GpsError) => void;
  /** El recorrido se cerró solo a la hora de cierre automático. */
  cerradoAuto?: (r: TrackRecord) => void;
}

/** Todo lo que el grabador necesita del exterior (así se puede probar sin móvil). */
export interface DepsRecorder {
  iniciarGps(alPunto: (p: TrackPoint) => void, alError: (e: GpsError) => void): Promise<GpsSession>;
  crearArchivo(path: string): Promise<void>;
  anexar(path: string, texto: string): Promise<void>;
  escribirTexto(path: string, texto: string): Promise<void>;
  leerTexto(path: string): Promise<string>;
  existe(path: string): Promise<boolean>;
  guardar(reg: TrackRecord): Promise<void>;
  borrar(id: string): Promise<void>;
  abiertos(): Promise<TrackRecord[]>;
  /** Recorridos ya cerrados (del técnico actual), para unir los del mismo día. */
  finalizados(): Promise<TrackRecord[]>;
  borrarArchivo(path: string): Promise<void>;
  /** Nombre del recorrido que empezó en `inicio`; si falta, se usa «Recorrido dd/mm/aaaa». */
  nombreTrack?(inicio: number): Promise<string>;
}

/** Código de campaña: el del formulario de la última ficha que creó este técnico (o, sin fichas, el de su primer formulario). */
async function nombreTrackReal(inicio: number): Promise<string> {
  let codigo = 'GEN';
  try {
    const formularios = await db.formularios.toArray();
    const mias = (await db.registros.toArray()).filter(esMio).sort((a, b) => b.creado - a.creado);
    const def = (mias[0] && formularios.find((f) => f.id_formulario === mias[0]!.id_formulario)) || [...formularios].sort((a, b) => a.id_formulario.localeCompare(b.id_formulario))[0];
    if (def) codigo = codigoFormulario(def.definicion);
  } catch {
    /* sin formularios en el dispositivo: se queda el código genérico */
  }
  return nombreTrackDia(inicio, usuarioActual().codigo, codigo);
}

const depsReales: DepsRecorder = {
  iniciarGps,
  crearArchivo,
  anexar,
  escribirTexto,
  leerTexto,
  existe,
  guardar: async (r) => void (await db.tracks.put(r)),
  borrar: (id) => db.tracks.delete(id),
  abiertos: () => db.tracks.where('status').equals('grabando').toArray(),
  finalizados: async () => (await db.tracks.where('status').equals('finalizado').toArray()).filter(esMio),
  borrarArchivo,
  nombreTrack: nombreTrackReal,
};

/**
 * Graba un recorrido (sin pausa: se inicia y se finaliza):
 *  - Cada punto se anexa al archivo `.jsonl` según llega (se serializa la cola para no desordenar).
 *  - Al finalizar se genera el `.gpx` a partir del `.jsonl`. Si ese día ya hay otro recorrido cerrado, el nuevo se une al
 *    anterior en el MISMO archivo (un <trkseg> por recorrido, sin línea entre ellos) y se vuelve a subir ese archivo.
 *  - A las 23:59 se cierra solo el recorrido que siga abierto.
 *  - Si la app muere en mitad de la grabación, `recuperarPendientes()` la finaliza al reabrir.
 *  - El grabador es independiente de cualquier pantalla: cerrar un panel NO detiene la grabación.
 */
export class TrackRecorder {
  private sesion: GpsSession | null = null;
  private registro: TrackRecord | null = null;
  private _estado: EstadoGrabacion = 'inactivo';
  private ultimo: TrackPoint | null = null;
  private ultimoGuardado: TrackPoint | null = null;
  private cierreEn = 0;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private cola: Promise<void> = Promise.resolve();
  private oyentes = new Set<(i: Instantanea) => void>();

  constructor(
    private readonly eventos: RecorderEvents = {},
    private readonly deps: DepsRecorder = depsReales,
  ) {}

  get estado(): EstadoGrabacion {
    return this._estado;
  }

  get instantanea(): Instantanea {
    return {
      estado: this._estado,
      registro: this.registro ? { ...this.registro } : null,
      ultimo: this.ultimoGuardado,
    };
  }

  /** Avisa de cada cambio de estado y de cada punto nuevo. Devuelve la función para darse de baja. */
  suscribir(fn: (i: Instantanea) => void): () => void {
    this.oyentes.add(fn);
    return () => this.oyentes.delete(fn);
  }

  private emitir(): void {
    const i = this.instantanea;
    this.oyentes.forEach((fn) => fn(i));
  }

  private abrirGps(): Promise<GpsSession> {
    return this.deps.iniciarGps(
      (p) => this.alPunto(p),
      (e) => this.eventos.error?.(e),
    );
  }

  async iniciar(): Promise<TrackRecord> {
    if (this._estado !== 'inactivo') throw new Error('Ya hay una grabación en curso');
    const id = crypto.randomUUID();
    const registro: TrackRecord = {
      id,
      status: 'grabando',
      startedAt: Date.now(),
      pointCount: 0,
      lengthM: 0,
      jsonlPath: `${CARPETA_TRACKS}/${id}.jsonl`,
    };
    await this.deps.crearArchivo(registro.jsonlPath);
    await this.deps.guardar(registro);
    this.registro = registro;
    this.ultimo = null;
    this.ultimoGuardado = null;
    this._estado = 'grabando';

    try {
      this.sesion = await this.abrirGps();
    } catch (e) {
      // Sin GPS no hay grabación: se deshace el registro vacío.
      this.registro = null;
      this._estado = 'inactivo';
      await this.deps.borrar(id);
      throw e;
    }
    this.programarCierre();
    this.emitir();
    return registro;
  }

  /** Próximo cierre automático (23:59 locales) y su temporizador. */
  private programarCierre(): void {
    const d = new Date();
    d.setHours(CIERRE_AUTOMATICO.hora, CIERRE_AUTOMATICO.minuto, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    this.cierreEn = d.getTime();
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => void this.comprobarCierre(), Math.min(this.cierreEn - Date.now(), 2_000_000_000));
  }

  /**
   * Cierra el recorrido si ya pasó la hora de cierre. Además del temporizador (que Android puede retrasar con la app en segundo plano),
   * se llama con cada punto GPS y al volver a la app.
   */
  async comprobarCierre(): Promise<void> {
    if (this._estado !== 'grabando' || !this.registro || Date.now() < this.cierreEn) return;
    const final = await this.parar();
    this.eventos.cerradoAuto?.(final);
  }

  /** Finaliza el recorrido. Si ese día ya había otro cerrado, se une a él y se devuelve el archivo resultante (`unido`). */
  async parar(): Promise<TrackRecord & { unido?: boolean }> {
    const reg = this.registro;
    if (!reg) throw new Error('No hay grabación en curso');
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    this._estado = 'inactivo';
    await this.sesion?.stop();
    this.sesion = null;
    this.registro = null;
    await this.cola;
    const final = await unirConDelDia(await finalizarArchivo(reg, false, this.deps), this.deps);
    this.ultimoGuardado = null;
    this.emitir();
    return final;
  }

  private alPunto(p: TrackPoint): void {
    const reg = this.registro;
    if (!reg || this._estado !== 'grabando') return;
    if (p.acc != null && p.acc > GPS.precisionMaximaM) return;

    const punto: TrackPoint = { ...p, seg: 0 };
    if (this.ultimo) reg.lengthM += distanciaM(this.ultimo, punto);
    this.ultimo = punto;
    this.ultimoGuardado = punto;
    reg.pointCount += 1;
    const guardarMeta = reg.pointCount % GPS.guardarMetadatosCadaN === 0;
    const instantanea = { ...reg };

    this.cola = this.cola
      .then(async () => {
        await this.deps.anexar(reg.jsonlPath, JSON.stringify(punto) + '\n');
        if (guardarMeta) await this.deps.guardar(instantanea);
      })
      .catch((err) => this.eventos.error?.({ code: 'ESCRITURA', message: String(err) }));

    this.eventos.punto?.(punto, instantanea);
    this.emitir();
    if (Date.now() >= this.cierreEn) void this.comprobarCierre();
  }

  /** Finaliza grabaciones que se quedaron abiertas (app cerrada/muerta). Devuelve las recuperadas. */
  async recuperarPendientes(): Promise<TrackRecord[]> {
    const abiertos = await this.deps.abiertos();
    const out: TrackRecord[] = [];
    for (const reg of abiertos) {
      if (this.registro?.id === reg.id) continue;
      out.push(await unirConDelDia(await finalizarArchivo(reg, true, this.deps), this.deps));
    }
    return out;
  }
}

async function finalizarArchivo(reg: TrackRecord, recuperado: boolean, deps: DepsRecorder): Promise<TrackRecord> {
  const puntos = (await deps.existe(reg.jsonlPath)) ? leerJsonl(await deps.leerTexto(reg.jsonlPath)) : [];
  const gpxPath = `${CARPETA_TRACKS}/${reg.id}.gpx`;
  const nombre = (await deps.nombreTrack?.(reg.startedAt)) ?? nombreRecorrido(reg.startedAt);
  if (puntos.length > 0) {
    await deps.escribirTexto(gpxPath, aGpx(puntos, nombre));
  }
  const final: TrackRecord = {
    ...reg,
    nombre,
    status: 'finalizado',
    endedAt: puntos.at(-1)?.t ?? Date.now(),
    pointCount: puntos.length,
    lengthM: longitudM(puntos),
    ...(puntos.length > 0 ? { gpxPath } : {}),
    ...(recuperado ? { recuperado: true } : {}),
  };
  await deps.guardar(final);
  return final;
}

const mismoDia = (a: number, b: number): boolean => new Date(a).toDateString() === new Date(b).toDateString();

/**
 * Si el mismo día (hora local) ya hay un recorrido cerrado, añade el nuevo a ese archivo como un tramo más y retira el nuevo.
 * El archivo resultante vuelve a quedar pendiente de subir (el servidor lo sustituye por su id).
 */
async function unirConDelDia(nuevo: TrackRecord, deps: DepsRecorder): Promise<TrackRecord & { unido?: boolean }> {
  if (!nuevo.gpxPath) return nuevo;
  const destino = (await deps.finalizados())
    .filter((t) => t.id !== nuevo.id && t.gpxPath && !t.rechazado && mismoDia(t.startedAt, nuevo.startedAt))
    .sort((a, b) => a.startedAt - b.startedAt)[0];
  if (!destino?.gpxPath) return nuevo;

  const previos = (await deps.existe(destino.jsonlPath)) ? leerJsonl(await deps.leerTexto(destino.jsonlPath)) : [];
  const siguiente = previos.reduce((m, p) => Math.max(m, p.seg ?? 0), -1) + 1;
  const nuevos = leerJsonl(await deps.leerTexto(nuevo.jsonlPath)).map((p) => ({ ...p, seg: siguiente + (p.seg ?? 0) }));
  await deps.anexar(destino.jsonlPath, nuevos.map((p) => JSON.stringify(p)).join('\n') + '\n');
  const todos = [...previos, ...nuevos];
  await deps.escribirTexto(destino.gpxPath, aGpx(todos, destino.nombre ?? nombreRecorrido(destino.startedAt)));
  const { subidoEn: _subido, ...resto } = destino;
  const unido: TrackRecord = { ...resto, endedAt: todos.at(-1)?.t ?? destino.endedAt ?? Date.now(), pointCount: todos.length, lengthM: longitudM(todos) };
  await deps.guardar(unido);
  await deps.borrar(nuevo.id);
  await deps.borrarArchivo(nuevo.jsonlPath);
  if (nuevo.gpxPath) await deps.borrarArchivo(nuevo.gpxPath);
  return { ...unido, unido: true };
}

/** Puntos de un track ya guardado (para dibujarlo). */
export async function puntosDe(reg: TrackRecord): Promise<TrackPoint[]> {
  return (await existe(reg.jsonlPath)) ? leerJsonl(await leerTexto(reg.jsonlPath)) : [];
}
