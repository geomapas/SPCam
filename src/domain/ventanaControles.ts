import { puede } from './permisos';
/**
 * Cuántos controles (puntos de prospección) se pintan al abrir la app y si la capa «Controles / Prospecciones» está encendida.
 * Sirve para web y móvil. Por defecto, los de los últimos 7 días; 0 = todos. Se guarda en el dispositivo (localStorage: lectura
 * inmediata, y la app ya pide al navegador que no lo borre) y cualquier cambio avisa con el evento `EVENTO_VENTANA`.
 */
export const EVENTO_VENTANA = 'spcam:ventana-controles';
export const DIAS_POR_DEFECTO = 7;
/** Opciones del ajuste: días hacia atrás; 0 = toda la campaña. */
export const OPCIONES_DIAS: readonly number[] = [1, 3, 7, 15, 30, 60, 90, 180, 0];

const CLAVE_DIAS = 'controles.ventanaDias';
const CLAVE_VISIBLE = 'controles.capaVisible';

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null; // navegación privada o almacenamiento bloqueado: se usa el valor por defecto
  }
}
function escribir(clave: string, valor: string): void {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: el cambio vale solo hasta cerrar */
  }
}
const avisar = (): void => void window.dispatchEvent(new CustomEvent(EVENTO_VENTANA));

/** Memoria por si el almacenamiento no deja escribir (vale hasta cerrar la app). */
let enMemoria: { dias?: number; visible?: boolean } = {};

/** Sin el permiso «ver_ventana_completa_fechas» la ventana no puede pasar de los días por defecto (el servidor también lo limita). */
const limitada = (d: number): number => (puede('ver_ventana_completa_fechas') || (d > 0 && d <= DIAS_POR_DEFECTO) ? d : DIAS_POR_DEFECTO);

export function ventanaDias(): number {
  if (enMemoria.dias !== undefined) return limitada(enMemoria.dias);
  const v = leer(CLAVE_DIAS);
  const n = v === null ? NaN : Number(v);
  return limitada(Number.isInteger(n) && n >= 0 && n <= 3650 ? n : DIAS_POR_DEFECTO);
}
export function fijarVentanaDias(dias: number): void {
  if (!Number.isInteger(dias) || dias < 0 || dias > 3650) return;
  enMemoria.dias = dias;
  escribir(CLAVE_DIAS, String(dias));
  avisar();
}

export function controlesVisibles(): boolean {
  if (enMemoria.visible !== undefined) return enMemoria.visible;
  return leer(CLAVE_VISIBLE) !== '0';
}
export function fijarControlesVisibles(v: boolean): void {
  if (v === controlesVisibles()) return;
  enMemoria.visible = v;
  escribir(CLAVE_VISIBLE, v ? '1' : '0');
  avisar();
}

const dos = (n: number): string => String(n).padStart(2, '0');
/** Fecha local AAAA-MM-DD. */
export const diaLocal = (d: Date): string => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

/** Primer día incluido (AAAA-MM-DD, hora local): hoy menos `dias` días (como los atajos de fecha de los filtros); '' si no hay límite. */
export function desdeDeDias(dias: number, hoy: Date = new Date()): string {
  if (dias <= 0) return '';
  return diaLocal(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias));
}
/** El primer día que se muestra al abrir según el ajuste actual ('' = todos). */
export const desdeVentana = (): string => desdeDeDias(ventanaDias());
/** ¿Cae esta fecha (ms) dentro de la ventana? Sin límite, siempre. */
export function dentroDeVentana(ms: number, dias: number = ventanaDias(), hoy: Date = new Date()): boolean {
  const d = desdeDeDias(dias, hoy);
  return d === '' || ms >= new Date(`${d}T00:00:00`).getTime();
}
/**
 * ¿Se pinta esta ficha del dispositivo en el mapa del móvil? Si la capa está encendida: las de la ventana de fechas y, siempre, las que
 * aún hay que atender (borradores, sin enviar o no aceptadas), para que una ficha pendiente nunca quede fuera de vista.
 */
export function fichaVisibleEnMapa(r: { fecha_hora: number; estado: string; pendienteNube: boolean; error_envio?: string | null }, dias: number = ventanaDias(), hoy: Date = new Date()): boolean {
  if (!controlesVisibles()) return false;
  return r.estado === 'BORRADOR' || r.pendienteNube || Boolean(r.error_envio) || dentroDeVentana(r.fecha_hora, dias, hoy);
}

/** Texto del ajuste: «7 días», «Toda la campaña». */
export const textoDias = (dias: number): string => (dias === 0 ? 'Toda la campaña' : dias === 1 ? '1 día' : `${dias} días`);

/** Solo para pruebas. */
export function _reiniciarMemoria(): void {
  enMemoria = {};
}
