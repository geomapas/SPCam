import { FOTOS } from '@/config';
import { iniciarBrujula, puntoCardinal } from '@/data/camara/brujula';
import { iconoCerrar } from '@/ui/shared/iconos';

export interface FotoTomada {
  /** Imagen de la cámara del sistema (sin sello ni compresión). Null si la foto viene en `lienzo`. */
  imagen: Blob | null;
  /** Fotograma de la vista previa ya a tamaño final (sin sello): se evita codificar y decodificar un JPEG intermedio, que era lo más lento. */
  lienzo?: HTMLCanvasElement;
  /** Rumbo de la cámara en el momento del disparo; null si no se pudo medir (cámara del sistema, sin sensor). */
  azimut: number | null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/**
 * Cámara a pantalla completa dentro de la app: vista previa, rumbo en directo y disparador. Se hace una foto y se cierra.
 * Así se conoce el rumbo exacto del momento del disparo (con la cámara del sistema no hay forma de saberlo).
 * Si la cámara no está disponible o no hay permiso, ofrece la cámara del sistema (sin rumbo). Devuelve null si se cancela.
 */
const CLAVE_CAMARA = 'spcam.camara.id';
function leerCamaraGuardada(): string | null {
  try {
    return localStorage.getItem(CLAVE_CAMARA);
  } catch {
    return null;
  }
}
function guardarCamara(id: string | null): void {
  try {
    if (id) localStorage.setItem(CLAVE_CAMARA, id);
    else localStorage.removeItem(CLAVE_CAMARA);
  } catch {
    /* sin almacenamiento: se elige la cámara en cada apertura */
  }
}

export function abrirCamara(): Promise<FotoTomada | null> {
  return new Promise((resolver) => {
    const brujula = iniciarBrujula();
    let flujo: MediaStream | null = null;
    let relojRumbo = 0;
    let cerrada = false;

    const raiz = el('div', 'camara');
    raiz.setAttribute('role', 'dialog');
    raiz.setAttribute('aria-label', 'Cámara');
    const video = el('video', 'camara-video');
    video.setAttribute('playsinline', '');
    video.muted = true;
    video.autoplay = true;
    video.controls = false;
    video.disablePictureInPicture = true;
    const cab = el('div', 'camara-cab');
    const cerrarBtn = el('button', 'camara-cerrar');
    cerrarBtn.type = 'button';
    cerrarBtn.setAttribute('aria-label', 'Cerrar la cámara');
    cerrarBtn.innerHTML = iconoCerrar(20);
    const rumboTxt = el('span', 'camara-rumbo dato-mono', 'Rumbo —');
    cab.append(cerrarBtn, rumboTxt);
    const pie = el('div', 'camara-pie');
    const disparador = el('button', 'camara-disparador');
    disparador.type = 'button';
    disparador.setAttribute('aria-label', 'Hacer la foto');
    disparador.disabled = true;
    pie.append(disparador);
    const mensaje = el('div', 'camara-mensaje');
    mensaje.hidden = true;
    raiz.append(video, cab, pie, mensaje);
    document.body.append(raiz);

    function terminar(r: FotoTomada | null): void {
      if (cerrada) return;
      cerrada = true;
      window.clearInterval(relojRumbo);
      brujula.parar();
      flujo?.getTracks().forEach((t) => t.stop());
      raiz.remove();
      resolver(r);
    }
    cerrarBtn.addEventListener('click', () => terminar(null));
    document.addEventListener(
      'keydown',
      function esc(e) {
        if (cerrada) document.removeEventListener('keydown', esc);
        else if (e.key === 'Escape') terminar(null);
      },
    );

    /** Sin cámara propia: se ofrece la del sistema (la foto sale sin flecha de rumbo). */
    function alternativa(texto: string): void {
      video.hidden = true;
      disparador.hidden = true;
      mensaje.hidden = false;
      mensaje.replaceChildren(el('p', undefined, texto));
      const b = el('button', 'btn btn-acento');
      b.type = 'button';
      b.textContent = 'Usar la cámara del sistema';
      const input = el('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.setAttribute('capture', 'environment');
      input.hidden = true;
      input.addEventListener('change', () => {
        const f = input.files?.[0];
        terminar(f ? { imagen: f, azimut: null } : null);
      });
      b.addEventListener('click', () => input.click());
      mensaje.append(b, input);
    }

    async function arrancar(): Promise<void> {
      if (!navigator.mediaDevices?.getUserMedia) return alternativa('Este dispositivo no permite usar la cámara dentro de la app.');
      try {
        // Misma configuración que la herramienta de fotos de GEOfotos, que va rápida: 2560×1440 (16:9) y la cámara trasera PRINCIPAL
        // (con varias traseras, el navegador puede escoger el gran angular o un modo 4:3 de más píxeles, más lento).
        const RES = { width: { ideal: 2560 }, height: { ideal: 1440 } };
        // Si ya se eligió cámara otra vez, se abre directamente (sin volver a listar cámaras ni abrir dos veces: es lo que alarga el arranque).
        const guardada = leerCamaraGuardada();
        let directa = false;
        if (guardada) {
          try {
            flujo = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: guardada }, ...RES }, audio: false });
            directa = true;
          } catch {
            guardarCamara(null);
          }
        }
        if (!flujo) flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, ...RES }, audio: false });
        if (!directa) try {
          const dispositivos = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
          const traseras = dispositivos.filter((d) => /back|trasera|rear|environment/i.test(d.label));
          const actual = flujo.getVideoTracks()[0]?.getSettings().deviceId;
          const principal =
            traseras.find((d) => /\b0,\s*facing back/i.test(d.label)) ??
            (traseras.length > 1 ? traseras.find((d) => !/wide|ultra|tele|macro|depth/i.test(d.label)) : undefined);
          if (principal && principal.deviceId !== actual) {
            const otro = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: principal.deviceId }, ...RES }, audio: false });
            flujo.getTracks().forEach((t) => t.stop());
            flujo = otro;
          }
        } catch {
          /* sin elegir cámara: se queda la que dio el sistema */
        }
        guardarCamara(flujo.getVideoTracks()[0]?.getSettings().deviceId ?? null);
      } catch {
        return alternativa('No se pudo abrir la cámara. Comprueba que has dado permiso de cámara a la app.');
      }
      if (cerrada) {
        flujo.getTracks().forEach((t) => t.stop());
        return;
      }
      // El visor se muestra solo cuando llega el primer fotograma: antes se veía medio segundo el icono de «play» gigante del WebView.
      const primerFotograma = new Promise<void>((ok) => {
        const listo = () => ok();
        video.addEventListener('playing', listo, { once: true });
        if ('requestVideoFrameCallback' in video) (video as HTMLVideoElement & { requestVideoFrameCallback: (f: () => void) => void }).requestVideoFrameCallback(listo);
        window.setTimeout(listo, 2500);
      });
      video.srcObject = flujo;
      await video.play().catch(() => undefined);
      await primerFotograma;
      video.classList.add('lista');
      disparador.disabled = false;
    }

    disparador.addEventListener('click', () => {
      if (!flujo) return;
      const azimut = brujula.rumbo(); // se lee en el instante del disparo
      disparador.disabled = true;
      void capturar(video).then(
        (lienzo) => terminar({ imagen: null, lienzo, azimut }),
        () => {
          disparador.disabled = false;
          alternativa('No se pudo hacer la foto con la cámara de la app.');
        },
      );
    });

    relojRumbo = window.setInterval(() => {
      const r = brujula.rumbo();
      rumboTxt.textContent = r === null ? 'Rumbo —' : `Rumbo ${Math.round(r)}° ${puntoCardinal(r)}`;
    }, 200);
    void arrancar();
  });
}

/**
 * La foto es el fotograma que se está viendo en la vista previa: sale al instante. (`ImageCapture.takePhoto()` del WebView
 * tarda de 2 a 6 s porque enfoca y dispara una captura aparte a resolución completa.) El fotograma se dibuja ya reducido al lado
 * mayor máximo, sin pasar por un JPEG intermedio (codificar a 12 MP y volver a leerlo costaba varios segundos en el móvil).
 */
async function capturar(video: HTMLVideoElement): Promise<HTMLCanvasElement> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error('sin imagen');
  const escala = Math.min(1, FOTOS.maxLado / Math.max(vw, vh));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.max(1, Math.round(vw * escala));
  lienzo.height = Math.max(1, Math.round(vh * escala));
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('sin imagen');
  ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height);
  return lienzo;
}
