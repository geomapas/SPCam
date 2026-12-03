import {
  bloquearHastaEntrar,
  borrarTokens,
  cerrarSesion,
  escucharRetornoNativo,
  iniciarLogin,
  loginConfigurado,
  procesarRetorno,
  procesarRetornoWeb,
  recuperarSesion,
  refrescarUsuario,
  type ResultadoPerfil,
} from '@/domain/sesion';
import { mostrarAviso } from './aviso';
import { iconoLogo } from './iconos';

const CLAVE_MOTIVO = 'spcam.motivoLogin';

const MENSAJES: Record<Exclude<ResultadoPerfil, 'ok'>, string> = {
  sin_acceso: 'Tu cuenta no está dada de alta en SPCam. Pide el alta al gestor.',
  sin_sesion: 'La sesión ha caducado. Vuelve a iniciar sesión.',
  sin_conexion: 'No se pudo conectar con el servidor. Comprueba la cobertura e inténtalo de nuevo.',
  error: 'No se pudo completar el acceso. Inténtalo de nuevo.',
};

/**
 * Deja pasar solo con sesión. Con una sesión ya guardada entra SIN conexión (offline primero) y comprueba
 * en segundo plano con el servidor; sin sesión muestra la pantalla de acceso (la primera vez hace falta cobertura).
 */
export async function exigirSesion(): Promise<void> {
  if (!loginConfigurado) return; // modo desarrollo
  bloquearHastaEntrar();

  let motivo: string | null = null;
  try {
    motivo = localStorage.getItem(CLAVE_MOTIVO);
    localStorage.removeItem(CLAVE_MOTIVO);
  } catch {
    /* sin almacenamiento */
  }

  let alEntrar: () => void = () => undefined;
  const entrada = new Promise<void>((r) => (alEntrar = r));
  let pantalla: ReturnType<typeof crearPantalla> | null = null;

  async function completar(retorno: () => Promise<boolean>): Promise<boolean> {
    try {
      if (!(await retorno())) return false;
    } catch {
      mostrarPantalla(MENSAJES.error);
      return false;
    }
    const r = await refrescarUsuario();
    if (r === 'ok') {
      pantalla?.quitar();
      alEntrar();
      return true;
    }
    if (r !== 'sin_conexion') await borrarTokens();
    mostrarPantalla(MENSAJES[r]);
    return false;
  }

  function mostrarPantalla(mensaje?: string | null): ReturnType<typeof crearPantalla> {
    const p = (pantalla ??= crearPantalla(() => void iniciarLogin().catch(() => mostrarPantalla(MENSAJES.error))));
    p.fijarMensaje(mensaje ?? null);
    return p;
  }

  // Móvil: el login termina en el navegador del sistema y vuelve por spcam://auth
  escucharRetornoNativo((direccion) => {
    pantalla?.ocupado(true);
    void completar(() => procesarRetorno(direccion));
  });

  // Web: la página se ha abierto al volver de Entra
  let volviendo = false;
  try {
    volviendo = await procesarRetornoWeb();
  } catch {
    motivo = MENSAJES.error;
  }
  if (volviendo) {
    mostrarPantalla(null).ocupado(true);
    if (await completar(async () => true)) return;
  } else if (await recuperarSesion()) {
    // Sesión guardada: se entra ya y se comprueba con el servidor cuando hay cobertura
    void refrescarUsuario().then(async (r) => {
      if (r === 'sin_acceso' || r === 'sin_sesion') {
        try {
          localStorage.setItem(CLAVE_MOTIVO, MENSAJES[r]);
        } catch {
          /* sin almacenamiento */
        }
        await cerrarSesion();
        mostrarAviso('Tu acceso ha cambiado. Se cierra la sesión.', 'error');
        setTimeout(() => location.reload(), 1500);
      }
    });
    return;
  } else {
    mostrarPantalla(motivo);
  }
  return entrada;
}

function crearPantalla(alPulsar: () => void) {
  const raiz = document.createElement('div');
  raiz.className = 'login';
  raiz.innerHTML = `
    <div class="login-caja">
      <div class="login-logo"><div class="logo-icono">${iconoLogo(16)}</div><span class="logo-texto"><span class="sp">SP</span>Cam</span></div>
      <p class="login-texto">Inicia sesión con tu cuenta de Microsoft para continuar.</p>
      <div class="login-error" role="alert" hidden></div>
      <button class="btn btn-acento btn-bloque login-boton" type="button">Iniciar sesión con Microsoft</button>
      <p class="login-nota">La primera vez necesitas cobertura. Después podrás trabajar sin conexión.</p>
    </div>`;
  const boton = raiz.querySelector<HTMLButtonElement>('.login-boton')!;
  const error = raiz.querySelector<HTMLElement>('.login-error')!;
  boton.addEventListener('click', alPulsar);
  document.body.append(raiz);
  return {
    fijarMensaje(m: string | null): void {
      error.hidden = !m;
      error.textContent = m ?? '';
      raiz.classList.remove('ocupado');
      boton.disabled = false;
    },
    ocupado(si: boolean): void {
      raiz.classList.toggle('ocupado', si);
      boton.disabled = si;
      if (si) error.hidden = true;
    },
    quitar(): void {
      raiz.remove();
    },
  };
}
