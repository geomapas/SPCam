import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { OFFLINE } from '@/config';
import { db } from '@/data/local/db';
import type { Fuente } from '@/domain/capas/catalogo';
import { claveTesela, recorrer, rangosDe, urlDeTesela, type CoordTesela, type Limites } from '@/domain/mapaOffline/teselas';
import type { Calidad, PesosTesela, ZonaOffline } from '@/domain/mapaOffline/zonas';

/** Los primeros bytes dicen si lo recibido es una imagen (el servicio, ante un error, a veces contesta un XML con código 200). */
const esImagen = (b: Uint8Array): boolean => (b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50);

/** Baja una tesela. En el APK con el cliente nativo (no tiene la restricción CORS del WebView); en el navegador, con fetch. */
export async function bajarTesela(url: string): Promise<Blob> {
  let bytes: Uint8Array;
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.request({ url, method: 'GET', responseType: 'blob', connectTimeout: 15_000, readTimeout: 20_000 });
    if (r.status !== 200 || typeof r.data !== 'string') throw new Error(`HTTP ${r.status}`);
    bytes = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0));
  } else {
    const r = await fetch(url, { mode: 'cors' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    bytes = new Uint8Array(await r.arrayBuffer());
  }
  if (bytes.length < 100 || !esImagen(bytes)) throw new Error('Respuesta que no es una imagen');
  return new Blob([bytes as BlobPart], { type: bytes[0] === 0xff ? 'image/jpeg' : 'image/png' });
}

/** Vuelve a comprimir la tesela en JPEG con la calidad dada. Si no mejora el peso original, se queda la original. */
export async function recomprimir(original: Blob, calidad: number): Promise<Blob> {
  const mapa = await createImageBitmap(original);
  try {
    const lienzo = document.createElement('canvas');
    lienzo.width = mapa.width;
    lienzo.height = mapa.height;
    const ctx = lienzo.getContext('2d');
    if (!ctx) return original;
    ctx.drawImage(mapa, 0, 0);
    const salida = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', calidad));
    return salida && salida.size < original.size ? salida : original;
  } finally {
    mapa.close();
  }
}

const dormir = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

async function conReintentos<T>(tarea: () => Promise<T>, señal: AbortSignal): Promise<T> {
  let ultimo: unknown;
  for (let i = 1; i <= OFFLINE.reintentos; i++) {
    if (señal.aborted) throw new Error('cancelada');
    try {
      return await tarea();
    } catch (e) {
      ultimo = e;
      if (i < OFFLINE.reintentos) await dormir(400 * i);
    }
  }
  throw ultimo;
}

/**
 * Mide de verdad el peso de las teselas de esta zona: baja unas cuantas repartidas por el recuadro (al zoom máximo) y las comprime
 * con cada calidad. Devuelve el peso medio por tesela; si no hay conexión, null (se usarán los valores por defecto).
 */
export async function medirMuestra(fuente: Fuente, limites: Limites, zoom: number): Promise<PesosTesela | null> {
  const [r] = rangosDe(limites, [zoom]);
  if (!r) return null;
  const columnas = r.x1 - r.x0 + 1;
  const filas = r.y1 - r.y0 + 1;
  const n = Math.min(OFFLINE.muestra, columnas * filas);
  const elegidas: CoordTesela[] = [];
  for (let i = 0; i < n; i++) {
    // repartidas por todo el recuadro (con una pequeña variación) para no medir solo una esquina
    const f = (i + 0.5) / n;
    const g = (((i * 5) % n) + 0.5) / n;
    elegidas.push({ z: zoom, x: r.x0 + Math.min(columnas - 1, Math.floor(f * columnas)), y: r.y0 + Math.min(filas - 1, Math.floor(g * filas)) });
  }
  const suma: PesosTesela = { alta: 0, media: 0, baja: 0 };
  let buenas = 0;
  await Promise.all(
    elegidas.map(async (t) => {
      try {
        const orig = await bajarTesela(urlDeTesela(fuente, t.z, t.x, t.y));
        for (const c of Object.keys(OFFLINE.calidades) as Calidad[]) {
          const tam = (await recomprimir(orig, OFFLINE.calidades[c])).size; // (no `suma[c] += await …`: con varias teselas a la vez se pisarían las sumas)
          suma[c] += tam;
        }
        buenas++;
      } catch {
        // una tesela que falla no invalida la muestra
      }
    }),
  );
  if (buenas === 0) return null;
  return { alta: suma.alta / buenas, media: suma.media / buenas, baja: suma.baja / buenas };
}

export interface Progreso {
  hechas: number;
  total: number;
  bytes: number;
  fallos: number;
}

export type ResultadoDescarga = 'completa' | 'cancelada' | 'sin-conexion';

/**
 * Descarga una zona: para cada tesela que aún no esté guardada, la baja, la recomprime y la guarda.
 * Es reanudable: las teselas que ya están se saltan, así que volver a lanzarla continúa donde se quedó.
 * El estado de la zona (`hechas`, `bytes`, `estado`) se va guardando en la base local.
 */
export async function descargarZona(
  zona: ZonaOffline,
  fuente: Fuente,
  señal: AbortSignal,
  alProgreso: (p: Progreso) => void,
): Promise<ResultadoDescarga> {
  const calidad = OFFLINE.calidades[zona.calidad];
  const rangos = rangosDe(zona.limites, zona.niveles);
  let hechas = 0;
  let bytes = zona.bytes;
  let fallos = 0;
  let fallosSeguidos = 0;
  let sinConexion = false;
  const aviso = () => alProgreso({ hechas, total: zona.total, bytes, fallos });

  await db.zonasOffline.put({ ...zona, estado: 'incompleta' });
  aviso();

  const iterador = recorrer(rangos);
  for (;;) {
    if (señal.aborted || sinConexion) break;
    const lote: CoordTesela[] = [];
    // (a mano con next(): un `for…of` con `break` cierra el generador y el siguiente lote saldría vacío)
    while (lote.length < OFFLINE.lote) {
      const sig = iterador.next();
      if (sig.done) break;
      lote.push(sig.value);
    }
    if (lote.length === 0) break;

    const claves = lote.map((t) => claveTesela(zona.fuente, t.z, t.x, t.y));
    const ya = new Set(await db.teselas.where(':id').anyOf(claves).primaryKeys());
    hechas += ya.size;
    const pendientes = lote.filter((_, i) => !ya.has(claves[i]!));

    const nuevas: { clave: string; datos: ArrayBuffer }[] = [];
    let siguiente = 0;
    const trabajador = async (): Promise<void> => {
      while (!señal.aborted && !sinConexion) {
        const t = pendientes[siguiente++];
        if (!t) return;
        try {
          const jpeg = await conReintentos(async () => recomprimir(await bajarTesela(urlDeTesela(fuente, t.z, t.x, t.y)), calidad), señal);
          const datos = await jpeg.arrayBuffer();
          nuevas.push({ clave: claveTesela(zona.fuente, t.z, t.x, t.y), datos });
          bytes += datos.byteLength;
          hechas++;
          fallosSeguidos = 0;
        } catch {
          if (señal.aborted) return;
          fallos++;
          if (++fallosSeguidos >= OFFLINE.fallosSeguidosMax) sinConexion = true;
        }
        aviso();
      }
    };
    await Promise.all(Array.from({ length: fuente.tipo === 'xyz' ? OFFLINE.concurrenciaTeselas : OFFLINE.concurrencia }, trabajador));
    if (nuevas.length) await db.teselas.bulkPut(nuevas);
    await db.zonasOffline.update(zona.id, { hechas, bytes });
  }

  const completa = !señal.aborted && !sinConexion && hechas >= zona.total;
  await db.zonasOffline.update(zona.id, { hechas, bytes, estado: completa ? 'completa' : 'incompleta' });
  aviso();
  if (completa) return 'completa';
  return señal.aborted ? 'cancelada' : 'sin-conexion';
}

