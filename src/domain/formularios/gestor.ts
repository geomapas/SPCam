import { FOTOS } from '@/config';
import { usuarioActual } from '@/domain/sesion';
import { codigoFormulario, nombrePuntoNuevo } from '@/domain/nombres';
import { construirEnvio, type CuerpoRegistro, type FotoParaEnviar } from './envio';
import { crearRegistroVacio, indexar, nuevoUid, recalcular, type Indice } from './motor';
import type { DefinicionFormulario, EstadoRegistro, FormularioLocal, FormularioNube, FotoLocal, RegistroLocal } from './tipos';

/** Lo que el gestor necesita del dispositivo (implementado en data/local/formularios.ts). */
export interface AlmacenFormularios {
  listarFormularios(): Promise<FormularioLocal[]>;
  /** Guarda las versiones descargadas y marca como asignados solo los formularios de `idsAsignados`. */
  guardarDescarga(formularios: FormularioLocal[], idsAsignados: string[]): Promise<void>;
  /** Más recientes primero. */
  listarRegistros(): Promise<RegistroLocal[]>;
  leerRegistro(id: string): Promise<RegistroLocal | undefined>;
  guardarRegistro(r: RegistroLocal): Promise<void>;
  /** Borra el registro y sus fotos. Con `avisarANube`, anota que falta avisar a la nube del borrado. */
  borrarRegistro(id: string, avisarANube: boolean): Promise<void>;
  /** Ids de fichas borradas en el dispositivo de las que aún no se ha avisado a la nube. */
  listarBorrados(): Promise<string[]>;
  quitarBorrado(id: string): Promise<void>;
  listarFotos(registro: string): Promise<FotoLocal[]>;
  guardarFoto(f: FotoLocal): Promise<void>;
  borrarFotos(ids: string[]): Promise<void>;
  /** Contenido de la foto en base64 (sin el prefijo `data:`). */
  base64DeFoto(f: FotoLocal): Promise<string>;
}

/** Fallo al enviar una ficha. `reintentable` = merece volver a intentarlo solo (sin cobertura, servidor caído). */
export class ErrorEnvio extends Error {
  constructor(
    mensaje: string,
    readonly reintentable: boolean,
  ) {
    super(mensaje);
    this.name = 'ErrorEnvio';
  }
}

/** Adónde se envían las fichas (implementado en data/api/registrosApi.ts). */
export interface DestinoRegistros {
  readonly disponible: boolean;
  /** Lanza ErrorEnvio si no se pudo. */
  enviar(id: string, cuerpo: CuerpoRegistro): Promise<void>;
  /** Borra la ficha en la nube (borrado lógico; si ya no existe, también vale). Lanza ErrorEnvio si no se pudo. */
  borrar(id: string): Promise<void>;
  /** Estado en la nube de las fichas propias recientes (para saber si un gestor las ha validado o reabierto). Opcional. */
  estados?(): Promise<Map<string, EstadoRegistro>>;
}

export interface ResultadoEnvio {
  enviadas: number;
  /** Rechazadas por el servidor (no se reintentan solas). */
  rechazadas: number;
  /** Borrados de fichas que se han comunicado a la nube. */
  borradas: number;
  /** Se paró por falta de conexión o de servidor: quedan pendientes. */
  sinConexion: boolean;
  /** Último mensaje de fallo (genérico), si lo hubo. */
  mensaje: string | null;
}

/** Lo que el gestor necesita de la nube (implementado en data/api/formulariosApi.ts). */
export interface OrigenFormularios {
  readonly disponible: boolean;
  descargar(): Promise<FormularioNube[]>;
}

export interface ResultadoDescarga {
  /** Formularios asignados ahora. */
  total: number;
  /** Versiones que no se tenían. */
  nuevas: number;
}

/** Formularios (descargados para trabajar sin conexión) y fichas rellenadas en el dispositivo. La interfaz usa esto. */
export class GestorFormularios {
  constructor(
    private readonly almacen: AlmacenFormularios,
    private readonly origen: OrigenFormularios,
    private readonly destino: DestinoRegistros,
  ) {}

  private readonly oyentes = new Set<() => void>();
  /** Avisa cuando cambian las fichas guardadas (para refrescar listas y pinpoints). Devuelve la función para dejar de escuchar. */
  suscribir(f: () => void): () => void {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  }
  private avisar(): void {
    for (const f of this.oyentes) f();
  }

  get nubeDisponible(): boolean {
    return this.origen.disponible;
  }

  /** Última versión descargada de cada formulario. */
  async listarFormularios(): Promise<FormularioLocal[]> {
    const todos = await this.almacen.listarFormularios();
    const ultimos = new Map<string, FormularioLocal>();
    for (const f of todos) {
      const previo = ultimos.get(f.id_formulario);
      if (!previo || f.version > previo.version) ultimos.set(f.id_formulario, f);
    }
    return [...ultimos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  /** Formularios con los que se pueden crear fichas nuevas (asignados en la última descarga). */
  async formulariosDisponibles(): Promise<FormularioLocal[]> {
    return (await this.listarFormularios()).filter((f) => f.asignado);
  }

  /** Baja de la nube los formularios asignados (última versión publicada) y los guarda en el dispositivo. */
  async descargar(): Promise<ResultadoDescarga> {
    const nube = await this.origen.descargar();
    const ahora = Date.now();
    const existentes = new Set((await this.almacen.listarFormularios()).map((f) => f.clave));
    const locales: FormularioLocal[] = nube.map((f) => ({
      clave: `${f.id_formulario}@${f.version}`,
      id_formulario: f.id_formulario,
      version: f.version,
      nombre: f.nombre,
      descripcion: f.descripcion,
      publicada_en: f.publicada_en,
      definicion: f.definicion,
      descargado_en: ahora,
      asignado: true,
    }));
    await this.almacen.guardarDescarga(
      locales,
      nube.map((f) => f.id_formulario),
    );
    return { total: nube.length, nuevas: locales.filter((f) => !existentes.has(f.clave)).length };
  }

  /** Definición (indexada) de la versión con la que se rellenó una ficha. */
  async indiceDe(id_formulario: string, version: number): Promise<Indice | null> {
    const f = (await this.almacen.listarFormularios()).find((x) => x.clave === `${id_formulario}@${version}`);
    return f ? indexar(f.definicion) : null;
  }

  async nuevoRegistro(formulario: FormularioLocal): Promise<RegistroLocal> {
    const def = formulario.definicion as DefinicionFormulario;
    const r = crearRegistroVacio(def, nuevoUid(), Date.now());
    const usados = new Set((await this.almacen.listarRegistros()).map((x) => x.nombre_punto).filter((n): n is string => !!n));
    r.nombre_punto = nombrePuntoNuevo(r.creado, usuarioActual().codigo, codigoFormulario(def), usados);
    await this.almacen.guardarRegistro(r);
    this.avisar();
    return r;
  }

  listarRegistros(): Promise<RegistroLocal[]> {
    return this.almacen.listarRegistros();
  }

  leerRegistro(id: string): Promise<RegistroLocal | undefined> {
    return this.almacen.leerRegistro(id);
  }

  /**
   * Guarda la ficha tal como está (autoguardado). Recalcula lo calculado y marca la hora de edición. Una ficha COMPLETA
   * que se edita vuelve a BORRADOR: hay que volver a pulsar «Completar» para que se valide de nuevo.
   */
  async guardarRegistro(r: RegistroLocal, ind: Indice, opciones: { esEdicion: boolean } = { esEdicion: true }): Promise<void> {
    recalcular(ind, r);
    r.modificado = Date.now();
    r.pendienteNube = true;
    r.error_envio = null; // una ficha tocada merece un nuevo intento
    if (opciones.esEdicion && r.estado === 'COMPLETO') r.estado = 'BORRADOR';
    await this.almacen.guardarRegistro(r);
    this.avisar();
  }

  /** Recalcula los campos calculados y las filas mínimas de la ficha (sin guardar). */
  recalcularFicha(r: RegistroLocal, ind: Indice): void {
    recalcular(ind, r);
  }

  // ── Fotos ──
  listarFotos(registro: string): Promise<FotoLocal[]> {
    return this.almacen.listarFotos(registro);
  }

  /** Guarda una foto (JPEG ya comprimido) de una pregunta/fila de la ficha. Lanza Error si se supera el máximo por ficha. */
  async anadirFoto(
    r: RegistroLocal,
    pregunta: string,
    filaUid: string | null,
    blob: Blob,
    toma: { lat: number | null; lon: number | null; azimut: number | null; fecha: number; numero?: number } | null = null,
  ): Promise<FotoLocal> {
    // Leer todas las fotos de la ficha (con sus imágenes) en cada disparo se hacía cada vez más lento: se cuenta una vez y se va sumando.
    let res = this.resumenFotos.get(r.id);
    if (!res) {
      const previas = await this.almacen.listarFotos(r.id);
      res = { n: previas.length, bytes: previas.reduce((n, f) => n + f.blob.size, 0), max: maxNumero(previas) };
    }
    if (res.n >= FOTOS.maxPorRegistro) throw new Error(`Máximo ${FOTOS.maxPorRegistro} fotos por ficha.`);
    if (res.bytes + blob.size > FOTOS.maxBytesFicha) {
      throw new Error('Las fotos de esta ficha pesan demasiado para enviarlas juntas. Quita alguna.');
    }
    const f: FotoLocal = {
      id: nuevoUid(),
      registro: r.id,
      pregunta,
      filaUid,
      fecha_hora: toma?.fecha ?? Date.now(),
      lat: toma ? toma.lat : r.lat,
      lon: toma ? toma.lon : r.lon,
      azimut: toma?.azimut ?? null,
      numero: toma?.numero ?? res.max + 1,
      blob,
    };
    await this.almacen.guardarFoto(f);
    this.resumenFotos.set(r.id, { n: res.n + 1, bytes: res.bytes + blob.size, max: Math.max(res.max, f.numero ?? 0) });
    return f;
  }

  /** Nº de fotos y bytes por ficha, para no releerlas todas al hacer una nueva. Se vacía al quitar fotos. */
  private readonly resumenFotos = new Map<string, { n: number; bytes: number; max: number }>();

  /** Reserva el nº de la próxima foto de la ficha (para imprimirlo en el sello antes de guardarla; dos disparos seguidos no repiten). */
  async reservarNumeroFoto(r: RegistroLocal): Promise<number> {
    let res = this.resumenFotos.get(r.id);
    if (!res) {
      const previas = await this.almacen.listarFotos(r.id);
      res = this.resumenFotos.get(r.id) ?? { n: previas.length, bytes: previas.reduce((n, f) => n + f.blob.size, 0), max: maxNumero(previas) };
      this.resumenFotos.set(r.id, res);
    }
    res.max += 1;
    return res.max;
  }

  quitarFotos(ids: string[]): Promise<void> {
    this.resumenFotos.clear();
    return ids.length > 0 ? this.almacen.borrarFotos(ids) : Promise.resolve();
  }

  // ── Envío a la nube ──
  /** Fichas borradas en el dispositivo que aún no se han borrado en la nube. */
  async pendientesDeBorrado(): Promise<string[]> {
    return this.almacen.listarBorrados();
  }

  /**
   * Pone al día en el dispositivo lo que un gestor ha hecho en la nube: una ficha VALIDADA ya no se puede modificar aquí (se queda
   * como validada y se descarta lo que estuviera pendiente de enviar), y si el gestor la reabre vuelve a ser COMPLETA.
   * Una ficha que el técnico está editando ahora (BORRADOR) no se toca. Devuelve cuántas fichas pasaron a validadas.
   */
  async sincronizarEstados(): Promise<number> {
    if (!this.destino.disponible || !this.destino.estados) return 0;
    const nube = await this.destino.estados();
    let validadas = 0;
    for (const r of await this.almacen.listarRegistros()) {
      const e = nube.get(r.id);
      if (!e || e === r.estado || r.estado === 'BORRADOR') continue;
      if (e === 'VALIDADO') {
        await this.almacen.guardarRegistro({ ...r, estado: 'VALIDADO', pendienteNube: false, error_envio: null });
        validadas++;
      } else if (e === 'COMPLETO' && r.estado === 'VALIDADO') {
        await this.almacen.guardarRegistro({ ...r, estado: 'COMPLETO', pendienteNube: false, error_envio: null });
      }
    }
    if (validadas > 0) this.avisar();
    return validadas;
  }

  /**
   * Guarda en el dispositivo una ficha que estaba solo en la nube (con su formulario y sus fotos) para poder abrirla y editarla
   * como cualquier otra. Queda como ya enviada. No toca qué formularios están asignados.
   */
  async importarDeNube(formulario: FormularioLocal, registro: RegistroLocal, fotos: FotoLocal[]): Promise<void> {
    const forms = await this.almacen.listarFormularios();
    if (!forms.some((f) => f.clave === formulario.clave)) {
      await this.almacen.guardarDescarga([formulario], [...new Set(forms.filter((f) => f.asignado).map((f) => f.id_formulario))]);
    }
    for (const f of fotos) await this.almacen.guardarFoto({ ...f, en_nube: true });
    await this.almacen.guardarRegistro({ ...registro, pendienteNube: false, enviado_en: registro.modificado, error_envio: null });
    this.avisar();
  }

  /** Fichas completas con cambios sin enviar. */
  async pendientesDeEnvio(): Promise<RegistroLocal[]> {
    return (await this.almacen.listarRegistros()).filter((r) => r.estado === 'COMPLETO' && r.pendienteNube);
  }

  private enviando: Promise<ResultadoEnvio> | null = null;

  /**
   * Envía a la nube las fichas COMPLETAS pendientes (respuestas y fotos de cada una, todo o nada). Las rechazadas por el servidor
   * no se reintentan solas (salvo `forzar`). Si se edita una ficha mientras se envía, sigue pendiente. Una sola ronda a la vez.
   */
  enviarPendientes(opciones: { forzar?: boolean } = {}): Promise<ResultadoEnvio> {
    if (this.enviando) return this.enviando;
    const tarea = this.rondaDeEnvio(opciones.forzar === true).finally(() => {
      this.enviando = null;
      this.avisar();
    });
    this.enviando = tarea;
    return tarea;
  }

  private async rondaDeEnvio(forzar: boolean): Promise<ResultadoEnvio> {
    const res: ResultadoEnvio = { enviadas: 0, borradas: 0, rechazadas: 0, sinConexion: false, mensaje: null };
    if (!this.destino.disponible) return res;
    // Primero los borrados: así una ficha borrada no se queda en la web mientras se envían las demás.
    for (const id of await this.almacen.listarBorrados()) {
      try {
        await this.destino.borrar(id);
      } catch (e) {
        if (e instanceof ErrorEnvio && e.reintentable) {
          res.sinConexion = true;
          res.mensaje = e.message;
          return res; // sin conexión: se reintenta en la próxima vuelta
        }
        // El servidor no lo acepta (p. ej. ficha ya validada): no merece reintentos. Se deja de insistir.
        res.rechazadas++;
        res.mensaje = 'El servidor no permitió borrar una ficha.';
      }
      await this.almacen.quitarBorrado(id);
      res.borradas++;
    }
    const formularios = await this.almacen.listarFormularios();
    const pendientes = (await this.pendientesDeEnvio()).filter((r) => forzar || !r.error_envio).reverse(); // las más antiguas primero
    for (const r of pendientes) {
      const f = formularios.find((x) => x.id_formulario === r.id_formulario && x.version === r.version);
      if (!f) {
        res.rechazadas++;
        res.mensaje = 'Falta la definición del formulario de una ficha.';
        continue;
      }
      const instantanea = r.modificado;
      try {
        const fotos: FotoParaEnviar[] = [];
        for (const foto of await this.almacen.listarFotos(r.id)) fotos.push({ foto, datos_base64: foto.en_nube ? undefined : await this.almacen.base64DeFoto(foto) });
        await this.destino.enviar(r.id, await construirEnvio(indexar(f.definicion as DefinicionFormulario), r, fotos));
      } catch (e) {
        const mensaje = e instanceof ErrorEnvio ? e.message : 'No se pudo enviar la ficha.';
        res.mensaje = mensaje;
        if (e instanceof ErrorEnvio && e.reintentable) {
          res.sinConexion = true;
          break; // sin conexión para una, sin conexión para todas
        }
        const actual = await this.almacen.leerRegistro(r.id);
        if (actual && actual.modificado === instantanea) await this.almacen.guardarRegistro({ ...actual, error_envio: mensaje });
        res.rechazadas++;
        continue;
      }
      const actual = await this.almacen.leerRegistro(r.id);
      if (actual && actual.modificado === instantanea) {
        await this.almacen.guardarRegistro({ ...actual, pendienteNube: false, enviado_en: Date.now(), error_envio: null });
      } // si se editó mientras se enviaba, queda pendiente y se enviará la versión nueva
      res.enviadas++;
    }
    return res;
  }

  /**
   * Borra la ficha del dispositivo. Si ya llegó alguna vez a la nube, se anota el borrado y se comunica en cuanto hay conexión
   * (se intenta ya mismo, sin esperar). Una ficha que nunca se envió no existe en la nube: no hay nada que avisar.
   */
  async borrarRegistro(id: string): Promise<void> {
    const r = await this.almacen.leerRegistro(id);
    const enLaNube = !!r && (r.estado === 'COMPLETO' || !!r.enviado_en);
    await this.almacen.borrarRegistro(id, enLaNube);
    this.avisar();
    if (enLaNube && this.destino.disponible) void this.enviarPendientes().catch(() => undefined);
  }
}

/** Mayor nº de foto de una lista; las antiguas sin número cuentan por su orden de toma. */
function maxNumero(fotos: FotoLocal[]): number {
  const orden = [...fotos].sort((a, b) => a.fecha_hora - b.fecha_hora);
  return orden.reduce((m, f, i) => Math.max(m, f.numero ?? i + 1), 0);
}
