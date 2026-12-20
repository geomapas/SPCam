import { FOTOS } from '@/config';
import { dibujarSello, type DatosSello } from './sello';

/**
 * Foto de la cámara de la app: el fotograma ya viene en un lienzo a tamaño final. Se imprime el sello encima y se codifica UNA vez
 * (si pasa del tamaño objetivo se baja la calidad y, si hace falta, el tamaño).
 */
/**
 * Codifica un lienzo como JPEG. Se usa `toDataURL` (síncrono) y no `toBlob`: en el WebView de Android `toBlob` tardaba ~13 s en una foto
 * de 2560 px, mientras que `toDataURL` (lo que usa la herramienta de GEOfotos) es rápido.
 */
async function lienzoAJpeg(c: HTMLCanvasElement, calidad: number): Promise<Blob | null> {
  await new Promise<void>((ok) => setTimeout(ok, 0)); // deja pintar «Procesando…» antes del trabajo pesado
  try {
    const url = c.toDataURL('image/jpeg', calidad);
    const coma = url.indexOf(',');
    if (coma < 0) return null;
    const bin = atob(url.slice(coma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/jpeg' });
  } catch {
    return new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', calidad));
  }
}

/** Tiempos de la última foto (diagnóstico temporal): dibujar el sello y codificar. */
export const tiemposUltimaFoto = { selloMs: 0, codificarMs: 0, codificaciones: 0, ancho: 0, alto: 0 };

export async function procesarLienzo(lienzo: HTMLCanvasElement, sello?: { datos: DatosSello; minimapa: ImageBitmap | null }): Promise<Blob> {
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar la imagen.');
  const t0 = performance.now();
  if (sello && FOTOS.sello.activo) dibujarSello(ctx, lienzo.width, lienzo.height, sello.datos, sello.minimapa);
  const t1 = performance.now();
  const codificar = lienzoAJpeg;
  // Como mucho DOS codificaciones: una a 0,78 y, si pasa del tamaño objetivo, una segunda con el tamaño reducido en proporción (antes
  // se repetía hasta 8 veces, y cada una cuesta segundos en el móvil).
  let n = 1;
  let blob = await codificar(lienzo, 0.78);
  if (!blob) throw new Error('No se pudo preparar la imagen.');
  if (blob.size > FOTOS.maxBytes) {
    const k = Math.max(0.4, Math.sqrt(FOTOS.maxBytes / blob.size) * 0.92);
    const menor = document.createElement('canvas');
    menor.width = Math.max(1, Math.round(lienzo.width * k));
    menor.height = Math.max(1, Math.round(lienzo.height * k));
    menor.getContext('2d')?.drawImage(lienzo, 0, 0, menor.width, menor.height);
    const b2 = await codificar(menor, 0.78);
    if (b2) blob = b2;
    n = 2;
  }
  tiemposUltimaFoto.selloMs = t1 - t0;
  tiemposUltimaFoto.codificarMs = performance.now() - t1;
  tiemposUltimaFoto.codificaciones = n;
  tiemposUltimaFoto.ancho = lienzo.width;
  tiemposUltimaFoto.alto = lienzo.height;
  return blob;
}

/**
 * Prepara una foto para guardarla y enviarla (con el `sello` impreso si se indica): respeta la orientación de la cámara, reduce el lado mayor y la recomprime
 * como JPEG hasta quedar por debajo del tamaño objetivo. Lanza un Error con texto para el usuario si no es una imagen.
 */
export async function procesarImagen(archivo: Blob, sello?: { datos: DatosSello; minimapa: ImageBitmap | null }): Promise<Blob> {
  let imagen: ImageBitmap;
  try {
    imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('No se pudo leer la imagen.');
  }
  try {
    let escala = Math.min(1, FOTOS.maxLado / Math.max(imagen.width, imagen.height));
    let calidad: number = FOTOS.calidad;
    let ultimo: Blob | null = null;
    for (let reduccion = 0; reduccion < 4; reduccion++) {
      // La imagen (y el sello) se dibuja una sola vez por tamaño; para bajar la calidad solo se vuelve a codificar.
      const w = Math.max(1, Math.round(imagen.width * escala));
      const h = Math.max(1, Math.round(imagen.height * escala));
      const lienzo = document.createElement('canvas');
      lienzo.width = w;
      lienzo.height = h;
      const ctx = lienzo.getContext('2d');
      if (!ctx) throw new Error('No se pudo preparar la imagen.');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(imagen, 0, 0, w, h);
      if (sello && FOTOS.sello.activo) dibujarSello(ctx, w, h, sello.datos, sello.minimapa);
      for (;;) {
        const blob = await lienzoAJpeg(lienzo, calidad);
        if (!blob) throw new Error('No se pudo preparar la imagen.');
        ultimo = blob;
        if (blob.size <= FOTOS.maxBytes) return blob;
        if (calidad > 0.7) calidad = Math.round((calidad - 0.05) * 100) / 100;
        else break;
      }
      escala *= 0.8;
    }
    if (ultimo) return ultimo;
    throw new Error('No se pudo preparar la imagen.');
  } finally {
    imagen.close();
  }
}
