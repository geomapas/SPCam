/**
 * Rumbo del dispositivo (hacia dónde apunta la cámara trasera), 0–360° con 0 = norte, a partir de los sensores del móvil.
 * Código puro (`rumboDeOrientacion`) + un escuchador que lo suaviza. Sin sensor, `rumbo()` devuelve null.
 */
const RAD = Math.PI / 180;

/** Rumbo del eje de la cámara trasera a partir de alpha/beta/gamma «absolutos» (fórmula del ejemplo de la W3C). null si apunta al suelo o al cielo. */
export function rumboDeOrientacion(alpha: number, beta: number, gamma: number): number | null {
  const x = beta * RAD;
  const y = gamma * RAD;
  const z = alpha * RAD;
  const vx = -Math.cos(z) * Math.sin(y) - Math.sin(z) * Math.sin(x) * Math.cos(y);
  const vy = -Math.sin(z) * Math.sin(y) + Math.cos(z) * Math.sin(x) * Math.cos(y);
  if (Math.hypot(vx, vy) < 0.15) return null; // cámara casi vertical: el rumbo no está definido
  const grados = Math.atan2(vx, vy) / RAD;
  return (grados + 360) % 360;
}

export interface Brujula {
  /** Último rumbo suavizado, o null si aún no hay lectura. */
  rumbo(): number | null;
  parar(): void;
}

export function iniciarBrujula(): Brujula {
  let actual: number | null = null;
  const alLeer = (e: Event) => {
    const o = e as DeviceOrientationEvent;
    if (o.alpha === null || o.beta === null || o.gamma === null) return;
    const r = rumboDeOrientacion(o.alpha, o.beta, o.gamma);
    if (r === null) return;
    if (actual === null) {
      actual = r;
      return;
    }
    // Suavizado circular (para que no «tiemble» pasando por el norte).
    const dif = ((r - actual + 540) % 360) - 180;
    actual = (actual + dif * 0.25 + 360) % 360;
  };
  window.addEventListener('deviceorientationabsolute', alLeer);
  return {
    rumbo: () => actual,
    parar: () => window.removeEventListener('deviceorientationabsolute', alLeer),
  };
}

const PUNTOS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
export const puntoCardinal = (grados: number): string => PUNTOS[Math.round((((grados % 360) + 360) % 360) / 45) % 8] as string;
