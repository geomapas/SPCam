import type { CuerpoPosicion } from '@/data/api/seguimientoApi';
import type { Instantanea } from './trackRecorder';

export const CADA_MS = 5 * 60_000;

interface Grabador {
  suscribir(fn: (i: Instantanea) => void): () => void;
}

/**
 * Envía la posición del técnico mientras graba: al empezar, luego como mucho cada 5 minutos
 * (se comprueba con cada punto GPS, así funciona con la pantalla apagada) y un último aviso
 * `grabando:false` al parar. En pausa no se envía. Si un envío falla no se reintenta: el siguiente lo sustituye.
 */
export function montarEmisorPosicion(
  grabador: Grabador,
  enviar: (c: CuerpoPosicion) => Promise<unknown>,
  ahora: () => number = Date.now,
): () => void {
  let ultimoEnvio = 0;
  let estadoPrevio: Instantanea['estado'] = 'inactivo';
  let ultimaConocida: { lat: number; lon: number; t: number; acc: number | null } | null = null;

  const mandar = (grabando: boolean, p: { lat: number; lon: number; t: number; acc: number | null }): void => {
    ultimoEnvio = ahora();
    void enviar({ lat: p.lat, lon: p.lon, t: Math.min(p.t, ahora()), grabando, ...(p.acc != null ? { precision_m: p.acc } : {}) }).catch(() => undefined);
  };

  return grabador.suscribir((i) => {
    if (i.ultimo) ultimaConocida = i.ultimo;
    if (i.estado === 'grabando' && i.ultimo) {
      if (ahora() - ultimoEnvio >= CADA_MS) mandar(true, i.ultimo);
    }
    if (i.estado === 'inactivo' && estadoPrevio !== 'inactivo' && ultimaConocida) {
      mandar(false, ultimaConocida);
      ultimaConocida = null;
      ultimoEnvio = 0;
    }
    estadoPrevio = i.estado;
  });
}
