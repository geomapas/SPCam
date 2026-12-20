import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { FOTOS } from '@/config';
import type { FuenteWms } from '@/domain/capas/catalogo';

/** Datos que se imprimen en la foto. */
export interface DatosSello {
  idControl: string;
  cuadricula: string | null;
  fecha: Date;
  lat: number | null;
  lon: number | null;
  /** Rumbo de la cámara (0–360°); null = sin flecha. */
  azimut: number | null;
}

const dos = (n: number) => String(n).padStart(2, '0');

/** Texto de cada campo configurable; null = no se imprime. */
const CAMPOS: Record<string, (d: DatosSello) => string | null> = {
  id: (d) => d.idControl,
  cuadricula: (d) => (d.cuadricula ? `Cuadrícula ${d.cuadricula}` : null),
  fechaHora: (d) =>
    `${dos(d.fecha.getDate())}/${dos(d.fecha.getMonth() + 1)}/${d.fecha.getFullYear()} ${dos(d.fecha.getHours())}:${dos(d.fecha.getMinutes())}:${dos(d.fecha.getSeconds())}`,
  coordenadas: (d) => (d.lat === null || d.lon === null ? null : `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}`),
};

export const lineasDelSello = (d: DatosSello, campos: readonly string[] = FOTOS.sello.campos): string[] =>
  campos.map((c) => CAMPOS[c]?.(d) ?? null).filter((t): t is string => t !== null);

// ── Minimapa ──
const R_TIERRA = 6378137;
/** Caja (EPSG:3857) de `metros` de lado centrada en el punto. */
export function cajaWebMercator(lat: number, lon: number, metros: number): [number, number, number, number] {
  const x = (lon * Math.PI * R_TIERRA) / 180;
  const y = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * R_TIERRA;
  const mitad = metros / 2 / Math.cos((lat * Math.PI) / 180); // en Mercator los metros «de mapa» crecen con la latitud
  return [x - mitad, y - mitad, x + mitad, y + mitad];
}

export function urlMinimapa(f: FuenteWms, lat: number, lon: number, metros: number, px: number): string {
  const [x0, y0, x1, y1] = cajaWebMercator(lat, lon, metros);
  const p = new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: f.version,
    REQUEST: 'GetMap',
    LAYERS: f.capas,
    STYLES: '',
    [f.version === '1.3.0' ? 'CRS' : 'SRS']: 'EPSG:3857',
    BBOX: `${x0},${y0},${x1},${y1}`,
    WIDTH: String(px),
    HEIGHT: String(px),
    FORMAT: f.formato,
  });
  return `${f.url}?${p.toString()}`;
}

let cacheMinimapa: { lat: number; lon: number; t: number; blob: Blob } | null = null;
/** Distancia aproximada en metros (de sobra para comparar puntos cercanos). */
function distanciaM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dy = (lat2 - lat1) * 111_320;
  const dx = (lon2 - lon1) * 111_320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/**
 * Baja el fondo del minimapa (ortofoto alrededor del punto). Sin conexión, sin permiso del servidor (CORS en el navegador)
 * o pasado el tiempo de espera devuelve null y el sello se dibuja con un fondo liso.
 */
export async function cargarMinimapa(lat: number, lon: number, fuente: FuenteWms): Promise<ImageBitmap | null> {
  // Varias fotos seguidas en el mismo sitio reutilizan el fondo ya descargado (sin esperar a la red).
  if (cacheMinimapa && Date.now() - cacheMinimapa.t < 10 * 60_000 && distanciaM(cacheMinimapa.lat, cacheMinimapa.lon, lat, lon) < 40) {
    try {
      return await createImageBitmap(cacheMinimapa.blob);
    } catch {
      cacheMinimapa = null;
    }
  }
  const url = urlMinimapa(fuente, lat, lon, FOTOS.sello.minimapaMetros, 384);
  const espera = new Promise<null>((ok) => setTimeout(() => ok(null), FOTOS.sello.minimapaEsperaMs));
  const bajar = async (): Promise<ImageBitmap | null> => {
    try {
      let blob: Blob;
      if (Capacitor.isNativePlatform()) {
        // El cliente nativo no tiene la restricción CORS del WebView.
        const r = await CapacitorHttp.request({ url, method: 'GET', responseType: 'blob', readTimeout: FOTOS.sello.minimapaEsperaMs });
        if (r.status !== 200 || typeof r.data !== 'string') return null;
        const bin = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0));
        blob = new Blob([bin], { type: 'image/jpeg' });
      } else {
        const r = await fetch(url, { mode: 'cors' });
        if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) return null;
        blob = await r.blob();
      }
      const bmp = await createImageBitmap(blob);
      cacheMinimapa = { lat, lon, t: Date.now(), blob };
      return bmp;
    } catch {
      return null;
    }
  };
  return Promise.race([bajar(), espera]);
}

// ── Dibujo ──
function rectRedondeado(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Flecha (triángulo con rabillo) que sale del centro en la dirección `azimut` (0 = arriba/norte). */
function flecha(ctx: CanvasRenderingContext2D, cx: number, cy: number, largo: number, azimut: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((azimut * Math.PI) / 180);
  const a = largo * 0.28;
  ctx.beginPath();
  ctx.moveTo(0, -largo);
  ctx.lineTo(a, -largo * 0.35);
  ctx.lineTo(a * 0.35, -largo * 0.45);
  ctx.lineTo(a * 0.35, 0);
  ctx.lineTo(-a * 0.35, 0);
  ctx.lineTo(-a * 0.35, -largo * 0.45);
  ctx.lineTo(-a, -largo * 0.35);
  ctx.closePath();
  ctx.fillStyle = '#ff5a4d';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, largo * 0.07);
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

/**
 * Imprime el sello en la parte inferior de la imagen: a la izquierda el minimapa con el punto y la flecha del rumbo, a la
 * derecha el texto (alineado a la derecha). Las medidas son proporcionales al lado menor, así que sirve para cualquier tamaño.
 */
export function dibujarSello(ctx: CanvasRenderingContext2D, w: number, h: number, datos: DatosSello, minimapa: ImageBitmap | null): void {
  const banda = Math.round(Math.min(w, h) * 0.16);
  const y0 = h - banda;
  const pad = Math.round(banda * 0.08);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, y0, w, banda);

  if (FOTOS.sello.minimapa) {
    const lado = banda - pad * 2;
    const x = pad;
    const y = y0 + pad;
    ctx.save();
    rectRedondeado(ctx, x, y, lado, lado, lado * 0.1);
    ctx.clip();
    if (minimapa) {
      ctx.drawImage(minimapa, x, y, lado, lado);
    } else {
      ctx.fillStyle = '#2f3e33';
      ctx.fillRect(x, y, lado, lado);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = Math.max(1, lado * 0.01);
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(x + (lado * i) / 4, y);
        ctx.lineTo(x + (lado * i) / 4, y + lado);
        ctx.moveTo(x, y + (lado * i) / 4);
        ctx.lineTo(x + lado, y + (lado * i) / 4);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, lado * 0.02);
    rectRedondeado(ctx, x, y, lado, lado, lado * 0.1);
    ctx.stroke();
    const cx = x + lado / 2;
    const cy = y + lado / 2;
    if (datos.azimut !== null) flecha(ctx, cx, cy, lado * 0.36, datos.azimut);
    // El punto donde se hizo la foto.
    ctx.beginPath();
    ctx.arc(cx, cy, lado * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = '#10b981';
    ctx.fill();
    ctx.lineWidth = Math.max(2, lado * 0.02);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    // Norte arriba.
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(lado * 0.13)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    // Sin sombra difuminada (`shadowBlur`): en el lienzo del WebView de Android es muy lenta. Un trazo oscuro da el mismo contraste.
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = Math.max(2, lado * 0.025);
    ctx.lineJoin = 'round';
    ctx.strokeText('N', x + lado * 0.06, y + lado * 0.04);
    ctx.fillText('N', x + lado * 0.06, y + lado * 0.04);
  }

  const lineas = lineasDelSello(datos);
  if (lineas.length > 0) {
    const alto = banda - pad * 2;
    const fuente = Math.min(alto / lineas.length / 1.25, banda * 0.2);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const paso = alto / lineas.length;
    lineas.forEach((t, i) => {
      ctx.font = `${i === 0 ? 700 : 500} ${Math.round(fuente)}px system-ui, sans-serif`;
      ctx.fillText(t, w - pad * 1.5, y0 + pad + paso * (i + 0.5));
    });
  }
  ctx.restore();
}
