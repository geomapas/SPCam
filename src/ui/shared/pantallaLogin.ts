import { bloquearHastaEntrar, borrarTokens, cerrarSesion, ErrorCredenciales, iniciarSesion, loginConfigurado, recuperarSesion, refrescarUsuario, type ResultadoPerfil } from '@/domain/sesion';
import { Capacitor } from '@capacitor/core';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import { correoHuella, fijarHuella, guardarAcceso, leerAcceso } from '@/data/auth/accesoLocal';
import { entrarConHuella, entrarSinConexion, usuarioActual } from '@/domain/sesion';
import { mostrarAviso } from './aviso';
import logoSPCam from '@/assets/logo-spcam.png';

const CLAVE_MOTIVO = 'spcam.motivoLogin';

const MENSAJES: Record<Exclude<ResultadoPerfil, 'ok'> | 'credenciales', string> = {
  credenciales: 'Correo o contraseña incorrectos.',
  sin_acceso: 'Tu cuenta no está activa en SPCam. Pide el alta al gestor.',
  sin_sesion: 'La sesión ha caducado. Vuelve a iniciar sesión.',
  sin_conexion: 'No se pudo conectar con el servidor. Comprueba la cobertura e inténtalo de nuevo.',
  error: 'No se pudo completar el acceso. Inténtalo de nuevo.',
};

/**
 * En el APK pide acceso cada vez que se abre la app: contraseña (sin conexión, contra el hash guardado) o huella.
 * En la web se mantiene la sesión guardada. La primera vez de cada usuario hace falta cobertura.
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

  const comprobarEnServidor = () =>
    refrescarUsuario().then(async (r) => {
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

  // Al entrar con la copia guardada (huella o sesión recordada) se espera un momento a que el servidor confirme los permisos ANTES de
  // montar la app: los botones se deciden al montarla y, si no, se quedarían con los permisos viejos.
  const esperarPermisos = (): Promise<unknown> =>
    navigator.onLine ? Promise.race([comprobarEnServidor(), new Promise((r) => setTimeout(r, 4000))]) : Promise.resolve();

  const nativa = Capacitor.isNativePlatform();
  if (!nativa && (await recuperarSesion())) return void (await esperarPermisos());
  const huella = nativa ? await correoHuella() : null;
  const acceso = huella ? await leerAcceso(huella) : undefined;

  return new Promise<void>((alEntrar) => {
    const pantalla = crearPantalla(async (correo, clave) => {
      pantalla.ocupado(true);
      let r: ResultadoPerfil = 'sin_conexion';
      try {
        if (navigator.onLine) {
          await iniciarSesion(correo, clave);
          r = await refrescarUsuario();
        }
      } catch (e) {
        if (e instanceof ErrorCredenciales) return void pantalla.fijarMensaje(MENSAJES.credenciales);
      }
      if (nativa && r === 'sin_conexion' && (await entrarSinConexion(correo, clave))) {
        pantalla.quitar();
        alEntrar();
        void comprobarEnServidor();
        return;
      }
      if (r === 'ok') {
        if (nativa) {
          await guardarAcceso(clave, usuarioActual());
          await ofrecerHuella(usuarioActual().email);
        }
        pantalla.quitar();
        alEntrar();
        return;
      }
      if (r !== 'sin_conexion') await borrarTokens();
      pantalla.fijarMensaje(MENSAJES[r]);
    });
    pantalla.fijarMensaje(motivo);
    if (huella && acceso) {
      const entrar = async () => {
        try {
          await BiometricAuth.authenticate({ reason: 'Entrar en SPCam', cancelTitle: 'Usar contraseña', allowDeviceCredential: false });
        } catch {
          return; // cancelada o no reconocida: queda la contraseña
        }
        if (!(await entrarConHuella(huella))) return;
        pantalla.ocupado(true);
        await esperarPermisos();
        pantalla.quitar();
        alEntrar();
      };
      pantalla.anadirBoton('Acceso con biometría', () => void entrar());
    }
  });
}

/** Si entra otro usuario, la huella del anterior se desactiva y se le ofrece activar la suya. */
async function ofrecerHuella(email: string): Promise<void> {
  const previa = await correoHuella();
  if (previa === email.toLowerCase()) return;
  if (previa) await fijarHuella(null);
  try {
    if (!(await BiometricAuth.checkBiometry()).isAvailable) return;
    if (!window.confirm('¿Quieres entrar con tu huella en este dispositivo? Cualquier huella registrada en él abrirá tu cuenta.')) return;
    await BiometricAuth.authenticate({ reason: 'Activar la huella', cancelTitle: 'Cancelar', allowDeviceCredential: false });
    await fijarHuella(email);
  } catch {
    /* cancelada: se sigue con contraseña */
  }
}

function crearPantalla(alEnviar: (correo: string, clave: string) => Promise<void>) {
  const raiz = document.createElement('div');
  raiz.className = 'login';
  raiz.innerHTML = `
    <div class="login-marca">
      <img class="login-logo-img" src="${logoSPCam}" alt="SPCam" width="230" height="230" />
      <p class="login-lema">Sistema de Prospecciones<br />de Castilla-La Mancha</p>
    </div>
    <form class="login-caja" novalidate>
      <p class="login-texto">Inicia sesión para continuar.</p>
      <div class="login-error" role="alert" hidden></div>
      <label class="login-campo"><span class="etiqueta-sec">Correo</span><input class="campo-texto" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required /></label>
      <label class="login-campo"><span class="etiqueta-sec">Contraseña</span><input class="campo-texto" name="password" type="password" autocomplete="current-password" required /></label>
      <button class="btn btn-acento btn-bloque login-boton" type="submit">Entrar</button>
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
    anadirBoton(texto: string, alPulsar: () => void): void {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-bloque login-boton-huella';
      b.textContent = texto;
      b.addEventListener('click', alPulsar);
      form.append(b);
    },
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
