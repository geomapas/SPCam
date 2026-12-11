import { crearRegistroVacio, indexar, nuevoUid, recalcular, type Indice } from './motor';
import type { DefinicionFormulario, FormularioLocal, FormularioNube, RegistroLocal } from './tipos';

/** Lo que el gestor necesita del dispositivo (implementado en data/local/formularios.ts). */
export interface AlmacenFormularios {
  listarFormularios(): Promise<FormularioLocal[]>;
  /** Guarda las versiones descargadas y marca como asignados solo los formularios de `idsAsignados`. */
  guardarDescarga(formularios: FormularioLocal[], idsAsignados: string[]): Promise<void>;
  /** Más recientes primero. */
  listarRegistros(): Promise<RegistroLocal[]>;
  leerRegistro(id: string): Promise<RegistroLocal | undefined>;
  guardarRegistro(r: RegistroLocal): Promise<void>;
  borrarRegistro(id: string): Promise<void>;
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
    const r = crearRegistroVacio(formulario.definicion as DefinicionFormulario, nuevoUid(), Date.now());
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
    if (opciones.esEdicion && r.estado === 'COMPLETO') r.estado = 'BORRADOR';
    await this.almacen.guardarRegistro(r);
    this.avisar();
  }

  /** Recalcula los campos calculados y las filas mínimas de la ficha (sin guardar). */
  recalcularFicha(r: RegistroLocal, ind: Indice): void {
    recalcular(ind, r);
  }

  async borrarRegistro(id: string): Promise<void> {
    await this.almacen.borrarRegistro(id);
    this.avisar();
  }
}
