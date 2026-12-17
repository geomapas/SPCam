import { FOTOS } from '@/config';
import { dibujarSello, type DatosSello } from './sello';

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
        const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', calidad));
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
