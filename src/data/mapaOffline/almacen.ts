import { Capacitor } from '@capacitor/core';
import { db } from '@/data/local/db';
import { claveTesela, dentroDeRangos, rangosDe, recorrer } from '@/domain/mapaOffline/teselas';
import type { ZonaOffline } from '@/domain/mapaOffline/zonas';

/** La ortofoto sin conexión solo existe en el APK (no en la web del técnico ni en el escritorio). */
export const hayOffline = (): boolean => __DESTINO__ === 'tecnico' && Capacitor.isNativePlatform();

/** Tesela guardada (JPEG ya recomprimido) o undefined si no se descargó. */
export async function leerTesela(fuente: string, z: number, x: number, y: number): Promise<ArrayBuffer | undefined> {
  return (await db.teselas.get(claveTesela(fuente, z, x, y)))?.datos;
}

export const listarZonas = async (): Promise<ZonaOffline[]> => (await db.zonasOffline.orderBy('creada').reverse().toArray());

export const guardarZona = async (z: ZonaOffline): Promise<void> => void (await db.zonasOffline.put(z));

/**
 * Borra una zona y sus teselas. Las teselas que también caen dentro de otra zona guardada (zonas que se solapan) se conservan.
 */
export async function borrarZona(id: string): Promise<void> {
  const zona = await db.zonasOffline.get(id);
  if (!zona) return;
  const otras = (await db.zonasOffline.toArray()).filter((o) => o.id !== id && o.fuente === zona.fuente);
  const rangosOtras = otras.map((o) => rangosDe(o.limites, o.niveles));
  let claves: string[] = [];
  const vaciar = async (): Promise<void> => {
    if (claves.length) await db.teselas.bulkDelete(claves);
    claves = [];
  };
  for (const t of recorrer(rangosDe(zona.limites, zona.niveles))) {
    if (rangosOtras.some((r) => dentroDeRangos(r, t.z, t.x, t.y))) continue;
    claves.push(claveTesela(zona.fuente, t.z, t.x, t.y));
    if (claves.length >= 2000) await vaciar();
  }
  await vaciar();
  await db.zonasOffline.delete(id);
}

/** Espacio que el sistema dice tener (aproximado; no siempre está disponible). */
export async function espacioDisponible(): Promise<{ libre: number; usado: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e || e.quota === undefined || e.usage === undefined) return null;
    return { libre: Math.max(0, e.quota - e.usage), usado: e.usage };
  } catch {
    return null;
  }
}
