import type { Feature, FeatureCollection } from 'geojson';
import { leerCapasDeArchivos } from '@/data/files/importarCapa';
import { exportarCapa, type FormatoExport } from '@/data/files/exportarCapa';
import { entregarArchivo } from '@/data/files/compartir';
import { OPACIDAD_RELLENO } from '@/config';
import { puede } from '@/domain/permisos';
import { nubeNoConectada, NubeNoDisponible, type FichaNube, type Nube, type ResultadoCompartir } from './nube';

/** Capa del proyecto: un archivo cargado por el usuario (SHP, GeoJSON, KML), guardado en el dispositivo. */
export interface CapaProyecto {
  id: string;
  nombre: string;
  /** Color del borde */
  color: string;
  /** Color del relleno; si no hay, es el mismo que el borde */
  relleno?: string;
  /** Opacidad del relleno (0 a 1); sin dato = la de GEOmapas */
  opacidad?: number;
  visible: boolean;
  creada: number;
  nElementos: number;
  /** false = quitada del panel pero guardada en el dispositivo (recuperable con «Añadir capa»). Sin dato = en el panel. */
  enPanel?: boolean;
  /** Hora del SERVIDOR (ms) de la versión de la nube que tiene este dispositivo. Sin dato = aún no está en la nube. */
  sincronizadaEn?: number;
  /** false = me la han compartido: solo lectura, no se sube. Sin dato = propia. */
  propia?: boolean;
  /** true = tiene cambios (capa nueva o ficha editada) que aún no están en la nube. */
  pendienteNube?: boolean;
  /** Última edición local de la ficha (ms); sirve para no marcar como sincronizada una edición hecha durante la subida. */
  modificadaEn?: number;
}

/** Resultado de una vuelta de sincronización con la nube. */
export interface ResumenSync {
  subidas: number;
  descargadas: number;
  actualizadas: number;
  errores: number;
}

export type CambiosCapa = Partial<Omit<CapaProyecto, 'id' | 'creada' | 'nElementos'>>;

/** Los datos (geometrías) van aparte de la ficha: la lista arranca rápido y solo se leen los datos de lo que se ve. */
export interface AlmacenProyecto {
  listar(): Promise<CapaProyecto[]>;
  leerDatos(id: string): Promise<FeatureCollection | undefined>;
  guardarNueva(capa: CapaProyecto, datos: FeatureCollection): Promise<void>;
  /** Reescribe los elementos de una capa y su ficha (nº de elementos, marcas de sincronización) en una sola operación. */
  reemplazarDatos(id: string, datos: FeatureCollection, ficha: Partial<Omit<CapaProyecto, 'id'>>): Promise<void>;
  actualizar(id: string, cambios: CambiosCapa): Promise<void>;
  borrar(id: string): Promise<void>;
  /** Capas que el usuario eliminó de este dispositivo: la sincronización automática no las vuelve a bajar. */
  leerDescartadas(): Promise<string[]>;
  guardarDescartadas(ids: string[]): Promise<void>;
}

/** La misma paleta que GEOmapas. */
export const PALETA = ['#e06c00', '#9b27c8', '#c8270e', '#0e8ec8', '#2f6fde', '#d4a017', '#b05a00', '#666666'];

const COLOR = /^#[0-9a-f]{6}$/i;

const textoError = (e: unknown): string => {
  if (e instanceof Error && e.name === 'QuotaExceededError') return 'no hay espacio suficiente en el dispositivo';
  return e instanceof Error ? e.message : String(e);
};

export const colorRelleno = (c: Pick<CapaProyecto, 'color' | 'relleno'>): string => c.relleno ?? c.color;
export const opacidadRelleno = (c: Pick<CapaProyecto, 'opacidad'>): number => c.opacidad ?? OPACIDAD_RELLENO;

export class GestorProyecto {
  private _capas: CapaProyecto[] = [];
  private oyentes = new Set<() => void>();
  /** Veces que han cambiado los elementos de cada capa en esta sesión (el mapa lo usa para releer lo que dibuja). */
  private versiones = new Map<string, number>();

  constructor(
    private readonly almacen: AlmacenProyecto,
    private readonly nube: Nube = nubeNoConectada,
  ) {}

  async cargar(): Promise<void> {
    try {
      this._capas = (await this.almacen.listar()).sort((a, b) => a.creada - b.creada);
    } catch (e) {
      console.warn('No se pudieron leer las capas del proyecto', e);
    }
    this.avisar();
  }

  /** Todas las capas guardadas en el dispositivo (en el panel o no). */
  get capas(): readonly CapaProyecto[] {
    return this._capas;
  }

  /** Las que se ven en el panel (y se pueden dibujar en el mapa). */
  get capasEnPanel(): readonly CapaProyecto[] {
    return this._capas.filter((c) => c.enPanel !== false);
  }

  /** Guardadas en el dispositivo pero quitadas del panel: se recuperan con «Añadir capa». */
  get guardadas(): readonly CapaProyecto[] {
    return this._capas.filter((c) => c.enPanel === false);
  }

  get nubeDisponible(): boolean {
    return this.nube.disponible;
  }

  datos(id: string): Promise<FeatureCollection | undefined> {
    return this.almacen.leerDatos(id);
  }

  suscribir(fn: () => void): () => void {
    this.oyentes.add(fn);
    return () => this.oyentes.delete(fn);
  }

  private avisar(): void {
    this.oyentes.forEach((fn) => fn());
  }

  async anadir(nombre: string, datos: FeatureCollection): Promise<CapaProyecto> {
    if (!puede('anadir_capas_proyecto')) throw new Error('No tienes permiso para añadir capas');
    const capa: CapaProyecto = {
      id: crypto.randomUUID(),
      nombre: nombre.trim() || 'Capa',
      color: PALETA[this._capas.length % PALETA.length]!,
      visible: true,
      creada: Date.now(),
      nElementos: datos.features.length,
      enPanel: true,
      pendienteNube: true,
      modificadaEn: Date.now(),
    };
    await this.almacen.guardarNueva(capa, datos); // si falla (p. ej. sin espacio), no se añade nada
    this._capas = [...this._capas, capa];
    this.avisar();
    this.programarSync(); // se sube sola en cuanto hay conexión
    return capa;
  }

  /** Cuántas veces se han cambiado los elementos de la capa en esta sesión; si cambia, hay que volver a leer sus datos. */
  versionDatos(id: string): number {
    return this.versiones.get(id) ?? 0;
  }

  /**
   * Añade elementos (p. ej. una medición) a una capa propia que ya existe. Se guardan en el dispositivo junto con el
   * nuevo número de elementos, y la capa queda pendiente de subir a la nube (última edición gana, por capa).
   */
  async anadirElementos(id: string, elementos: Feature[]): Promise<CapaProyecto> {
    if (!puede('editar_capas_proyecto')) throw new Error('No tienes permiso para editar capas');
    const capa = this._capas.find((c) => c.id === id);
    if (!capa) throw new Error('La capa ya no existe');
    if (capa.propia === false) throw new Error('Esa capa es de solo lectura (te la han compartido)');
    if (elementos.length === 0) return capa;
    const actuales = await this.almacen.leerDatos(id);
    if (!actuales) throw new Error('No se encontraron los datos de la capa');
    const datos: FeatureCollection = { ...actuales, features: [...actuales.features, ...elementos] };
    const ficha = { nElementos: datos.features.length, pendienteNube: true, modificadaEn: Math.max(Date.now(), (capa.modificadaEn ?? 0) + 1) };
    await this.almacen.reemplazarDatos(id, datos, ficha); // si falla (p. ej. sin espacio), la capa queda como estaba
    this.versiones.set(id, this.versionDatos(id) + 1);
    const nueva: CapaProyecto = { ...capa, ...ficha };
    this._capas = this._capas.map((c) => (c.id === id ? nueva : c));
    this.avisar();
    this.programarSync(); // se sube sola en cuanto hay conexión
    return nueva;
  }

  /** Lee los archivos y añade cada capa. Un archivo que falla no impide cargar los demás. */
  async anadirArchivos(archivos: File[]): Promise<{ anadidas: CapaProyecto[]; errores: string[] }> {
    const { capas, errores } = await leerCapasDeArchivos(archivos);
    const anadidas: CapaProyecto[] = [];
    for (const c of capas) {
      try {
        anadidas.push(await this.anadir(c.nombre, c.datos));
      } catch (e) {
        errores.push(`«${c.nombre}»: ${textoError(e)}`);
      }
    }
    return { anadidas, errores };
  }

  alternarVisible(id: string, visible?: boolean): void {
    if (!puede('ver_capas_proyecto')) return;
    const c = this._capas.find((x) => x.id === id);
    if (!c) return;
    const v = visible ?? !c.visible;
    if (v === c.visible) return;
    this.cambiar(id, { visible: v });
  }

  /** Cambio rápido del color del borde (el punto de color de la lista). */
  cambiarColor(id: string, color: string): void {
    if (!puede('editar_capas_proyecto') || !COLOR.test(color)) return;
    this.cambiar(id, { color, relleno: color });
  }

  /** Edición completa: nombre, color (borde y relleno) y opacidad del relleno. Devuelve false si algo no es válido. */
  editar(id: string, cambios: { nombre?: string; color?: string; relleno?: string; opacidad?: number }): boolean {
    if (!puede('editar_capas_proyecto')) return false;
    if (!this._capas.some((c) => c.id === id)) return false;
    const nuevo: CambiosCapa = {};
    if (cambios.nombre !== undefined) {
      const n = cambios.nombre.trim();
      if (!n) return false;
      nuevo.nombre = n.slice(0, 80);
    }
    if (cambios.color !== undefined) {
      if (!COLOR.test(cambios.color)) return false;
      nuevo.color = cambios.color;
      nuevo.relleno = cambios.color; // un solo color por capa: el relleno sigue al borde (la opacidad se ajusta aparte)
    }
    if (cambios.relleno !== undefined) {
      if (!COLOR.test(cambios.relleno)) return false;
      nuevo.relleno = cambios.relleno;
    }
    if (cambios.opacidad !== undefined) {
      if (!Number.isFinite(cambios.opacidad)) return false;
      nuevo.opacidad = Math.min(1, Math.max(0, Math.round(cambios.opacidad * 100) / 100));
    }
    this.cambiar(id, nuevo);
    return true;
  }

  /** Quita la capa del panel y del mapa, pero la conserva en el dispositivo: se puede recuperar con «Añadir capa». */
  quitarDelPanel(id: string): void {
    if (!puede('eliminar_capas_proyecto')) return;
    this.cambiar(id, { enPanel: false });
  }

  /** Vuelve a poner en el panel una capa guardada (y la hace visible). */
  ponerEnPanel(id: string): void {
    if (!puede('anadir_capas_proyecto')) return;
    this.cambiar(id, { enPanel: true, visible: true });
  }

  /** Cambio hecho por el usuario: si toca la ficha (nombre, color, opacidad) de una capa propia, queda pendiente de subir. */
  private cambiar(id: string, cambios: CambiosCapa): void {
    const capa = this._capas.find((c) => c.id === id);
    const tocaFicha = ['nombre', 'color', 'relleno', 'opacidad'].some((k) => k in cambios);
    const todo: CambiosCapa =
      tocaFicha && capa?.propia !== false ? { ...cambios, pendienteNube: true, modificadaEn: Math.max(Date.now(), (capa?.modificadaEn ?? 0) + 1) } : cambios;
    this.guardarCambios(id, todo);
    if (todo.pendienteNube) this.programarSync();
  }

  /** Guarda un cambio en memoria y en el dispositivo, sin marcarlo como pendiente (lo usa también la sincronización). */
  private guardarCambios(id: string, cambios: CambiosCapa): void {
    this._capas = this._capas.map((c) => (c.id === id ? { ...c, ...cambios } : c));
    this.avisar();
    void this.almacen.actualizar(id, cambios).catch((e) => console.warn('No se pudo guardar el cambio de la capa', e));
  }

  /** Borra la capa del dispositivo para siempre. La interfaz pide confirmación antes. */
  async eliminar(id: string): Promise<void> {
    if (!puede('eliminar_capas_proyecto')) throw new Error('No tienes permiso para eliminar capas');
    const capa = this._capas.find((c) => c.id === id);
    if (capa?.sincronizadaEn) {
      // Sigue en la nube: se anota para que la sincronización automática no la vuelva a bajar a este dispositivo.
      await this.almacen.guardarDescartadas([...new Set([...(await this.almacen.leerDescartadas()), id])]);
    }
    await this.almacen.borrar(id);
    this._capas = this._capas.filter((c) => c.id !== id);
    this.avisar();
  }

  // ── descargar y compartir ──

  /** Exporta la capa (KML, SHP o XLSX). En el móvil abre «compartir»; en el navegador descarga el archivo. */
  async descargar(id: string, formato: FormatoExport): Promise<'compartido' | 'descargado'> {
    if (!puede('descargar_capas_proyecto')) throw new Error('No tienes permiso para descargar capas');
    const capa = this._capas.find((c) => c.id === id);
    if (!capa) throw new Error('La capa ya no existe');
    const datos = await this.almacen.leerDatos(id);
    if (!datos) throw new Error('No se encontraron los datos de la capa');
    const archivo = exportarCapa(formato, capa.nombre, datos);
    return entregarArchivo(archivo.nombre, archivo.bytes, archivo.mime, capa.nombre);
  }

  // ── nube ──

  /** Sube la capa a la nube para tenerla a salvo. Lanza NubeNoDisponible mientras no esté conectada. */
  async sincronizar(id: string): Promise<void> {
    if (!puede('sincronizar_capas_proyecto')) throw new Error('No tienes permiso para sincronizar capas');
    if (!this.nube.disponible) throw new NubeNoDisponible();
    const capa = this._capas.find((c) => c.id === id);
    const datos = capa ? await this.almacen.leerDatos(id) : undefined;
    if (!capa || !datos) throw new Error('No se encontraron los datos de la capa');
    const antes = capa.modificadaEn;
    const hora = await this.nube.subir(capa, datos);
    this.guardarCambios(id, this.cambiosTrasSubir(id, antes, hora));
  }

  /** Marca como sincronizada la versión subida, salvo que se haya editado mientras tanto. */
  private cambiosTrasSubir(id: string, modificadaAntes: number | undefined, hora: number): CambiosCapa {
    const ahora = this._capas.find((c) => c.id === id);
    return ahora?.modificadaEn === modificadaAntes ? { sincronizadaEn: hora, pendienteNube: false } : { sincronizadaEn: hora };
  }

  /** Da una copia de la capa a cada destinatario (pasa a ser suya). Si aún no está en la nube, la sube antes. */
  async compartirCon(id: string, correos: string[]): Promise<ResultadoCompartir> {
    if (!puede('compartir_capas_proyecto')) throw new Error('No tienes permiso para compartir capas');
    if (!this.nube.disponible) throw new NubeNoDisponible();
    const capa = this._capas.find((c) => c.id === id);
    if (!capa) throw new Error('La capa ya no existe');
    if (!capa.sincronizadaEn) await this.sincronizar(id); // para compartirla tiene que estar antes en la nube
    return this.nube.compartirCon(correos, capa);
  }

  /** Capas que están en la nube y no en este dispositivo. */
  async listarEnNube(): Promise<FichaNube[]> {
    if (!this.nube.disponible) return [];
    const locales = new Set(this._capas.map((c) => c.id));
    return (await this.nube.listar()).filter((f) => !locales.has(f.id));
  }

  /** Descarga una capa de la nube, la guarda en el dispositivo y la pone en el panel. */
  async recuperarDeNube(id: string): Promise<CapaProyecto> {
    if (!puede('anadir_capas_proyecto')) throw new Error('No tienes permiso para añadir capas');
    const { capa, datos } = await this.nube.descargar(id);
    const nueva: CapaProyecto = { ...capa, enPanel: true, visible: true };
    await this.almacen.guardarNueva(nueva, datos);
    this._capas = [...this._capas, nueva];
    this.avisar();
    return nueva;
  }

  // ── sincronización automática ──

  private sincEnCurso: Promise<ResumenSync> | null = null;
  private sincRepetir = false;
  private sincTemporizador: ReturnType<typeof setTimeout> | undefined;
  private oyentesSync = new Set<(r: ResumenSync) => void>();

  /** Avisa al terminar cada vuelta de sincronización (la interfaz lo usa para informar de capas nuevas). */
  alSincronizar(fn: (r: ResumenSync) => void): void {
    this.oyentesSync.add(fn);
  }

  /** Pide una sincronización en breve (agrupa varios cambios seguidos). */
  programarSync(): void {
    if (!this.nube.disponible) return;
    clearTimeout(this.sincTemporizador);
    this.sincTemporizador = setTimeout(() => void this.sincronizarTodo(), 1500);
  }

  private pendiente(c: CapaProyecto): boolean {
    return c.propia !== false && (c.pendienteNube === true || c.sincronizadaEn === undefined);
  }

  /**
   * Pone al día este dispositivo con la nube: sube lo pendiente y baja lo que falta (capas propias de otros
   * dispositivos y las compartidas) para que aparezcan en el mapa sin cargarlas. Sin conexión no hace nada y
   * lo pendiente queda para la próxima vuelta. Última edición gana (por capa).
   */
  sincronizarTodo(): Promise<ResumenSync> {
    if (this.sincEnCurso) {
      this.sincRepetir = true;
      return this.sincEnCurso;
    }
    this.sincEnCurso = this.vueltaSync()
      .catch((e): ResumenSync => {
        console.warn('Sincronización con la nube', e);
        return { subidas: 0, descargadas: 0, actualizadas: 0, errores: 1 };
      })
      .finally(() => {
        this.sincEnCurso = null;
        if (this.sincRepetir) {
          this.sincRepetir = false;
          this.programarSync();
        }
      });
    return this.sincEnCurso;
  }

  private async vueltaSync(): Promise<ResumenSync> {
    const r: ResumenSync = { subidas: 0, descargadas: 0, actualizadas: 0, errores: 0 };
    if (!this.nube.disponible || (typeof navigator !== 'undefined' && navigator.onLine === false)) return r;

    // 1) subir lo pendiente
    if (puede('sincronizar_capas_proyecto')) {
      for (const c of this._capas.filter((x) => this.pendiente(x))) {
        try {
          const datos = await this.almacen.leerDatos(c.id);
          if (!datos) continue;
          const hora = await this.nube.subir(c, datos);
          this.guardarCambios(c.id, this.cambiosTrasSubir(c.id, c.modificadaEn, hora));
          r.subidas++;
        } catch (e) {
          r.errores++;
          console.warn(`No se pudo subir «${c.nombre}»`, e);
        }
      }
    }

    // 2) bajar lo que falta y aplicar cambios de ficha hechos en otros dispositivos
    if (puede('ver_capas_proyecto')) {
      let fichas: FichaNube[];
      try {
        fichas = await this.nube.listar();
      } catch (e) {
        r.errores++;
        console.warn('No se pudo consultar la nube', e);
        return r;
      }
      const descartadas = new Set(await this.almacen.leerDescartadas());
      for (const f of fichas) {
        const local = this._capas.find((c) => c.id === f.id);
        try {
          if (!local) {
            if (descartadas.has(f.id) || !puede('anadir_capas_proyecto')) continue;
            await this.recuperarDeNube(f.id);
            r.descargadas++;
          } else if (!this.pendiente(local) && local.sincronizadaEn !== undefined && f.actualizada > local.sincronizadaEn) {
            this.guardarCambios(f.id, {
              nombre: f.nombre,
              color: f.color,
              relleno: f.color,
              opacidad: f.opacidad,
              sincronizadaEn: f.actualizada,
            });
            r.actualizadas++;
          }
        } catch (e) {
          r.errores++;
          console.warn(`No se pudo bajar «${f.nombre}»`, e);
        }
      }
    }

    this.oyentesSync.forEach((fn) => fn(r));
    return r;
  }
}
