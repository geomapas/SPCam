import { bloquearHastaEntrar, borrarTokens, cerrarSesion, ErrorCredenciales, iniciarSesion, loginConfigurado, recuperarSesion, refrescarUsuario, type ResultadoPerfil } from '@/domain/sesion';
import { mostrarAviso } from './aviso';
import { iconoLogo } from './iconos';

const CLAVE_MOTIVO = 'spcam.motivoLogin';

const MENSAJES: Record<Exclude<ResultadoPerfil, 'ok'> | 'credenciales', string> = {
  credenciales: 'Correo o contraseña incorrectos.',
  sin_acceso: 'Tu cuenta no está activa en SPCam. Pide el alta al gestor.',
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

  if (await recuperarSesion()) {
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
  }

  return new Promise<void>((alEntrar) => {
    const pantalla = crearPantalla(async (correo, clave) => {
      pantalla.ocupado(true);
      try {
        await iniciarSesion(correo, clave);
      } catch (e) {
        pantalla.fijarMensaje(e instanceof ErrorCredenciales ? MENSAJES.credenciales : MENSAJES.sin_conexion);
        return;
      }
      const r = await refrescarUsuario();
      if (r === 'ok') {
        pantalla.quitar();
        alEntrar();
        return;
      }
      if (r !== 'sin_conexion') await borrarTokens();
      pantalla.fijarMensaje(MENSAJES[r]);
    });
    pantalla.fijarMensaje(motivo);
  });
}

function crearPantalla(alEnviar: (correo: string, clave: string) => Promise<void>) {
  const raiz = document.createElement('div');
  raiz.className = 'login';
  raiz.innerHTML = `
    <form class="login-caja" novalidate>
      <div class="login-logo"><div class="logo-icono">${iconoLogo(16)}</div><span class="logo-texto"><span class="sp">SP</span>Cam</span></div>
      <p class="login-texto">Inicia sesión para continuar.</p>
      <div class="login-error" role="alert" hidden></div>
      <label class="login-campo"><span class="etiqueta-sec">Correo</span><input class="campo-texto" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required /></label>
      <label class="login-campo"><span class="etiqueta-sec">Contraseña</span><input class="campo-texto" name="password" type="password" autocomplete="current-password" required /></label>
      <button class="btn btn-acento btn-bloque login-boton" type="submit">Entrar</button>
      <p class="login-nota">La primera vez necesitas cobertura. Después podrás trabajar sin conexión.</p>
    </form>`;
  const form = raiz.querySelector<HTMLFormElement>('form')!;
  const boton = raiz.querySelector<HTMLButtonElement>('.login-boton')!;
  const error = raiz.querySelector<HTMLElement>('.login-error')!;
  const correo = form.elements.namedItem('email') as HTMLInputElement;
  const clave = form.elements.namedItem('password') as HTMLInputElement;
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (boton.disabled) return;
    if (!correo.value.trim() || !clave.value) return void api.fijarMensaje('Escribe tu correo y tu contraseña.');
    void alEnviar(correo.value, clave.value);
  });
  document.body.append(raiz);
  const api = {
    fijarMensaje(m: string | null): void {
      error.hidden = !m;
      error.textContent = m ?? '';
      raiz.classList.remove('ocupado');
      boton.disabled = false;
      if (m) clave.select();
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
  return api;
}
