import { actualizarUsuarioNube, crearUsuarioNube, listarUsuariosNube, type Entidad, type UsuarioGestion } from '@/data/api/usuariosApi';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoLapiz, iconoMas } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';

/** «Usuarios y roles» (solo superusuario): lista, alta, cambio de rol, desactivar y poner contraseña. */
const ROLES: Array<{ id: UsuarioGestion['rol']; texto: string }> = [
  { id: 'tecnico', texto: 'Técnico' },
  { id: 'colaborador', texto: 'Colaborador' },
  { id: 'gestor', texto: 'Gestor' },
];
/** Entidad (dato informativo; no da ni quita permisos). */
const ENTIDADES: Array<{ id: Entidad; texto: string }> = [
  { id: 'JCCM', texto: 'JCCM' },
  { id: 'GEACAM', texto: 'Geacam' },
  { id: 'EXTERNO', texto: 'Externo' },
];
const textoEntidad = (u: UsuarioGestion): string => ENTIDADES.find((x) => x.id === u.entidad)?.texto ?? '';

/** Opciones del selector: «Gestor superusuario» = rol gestor + superusuario. */
const OPCIONES: Array<{ id: string; texto: string }> = [...ROLES.map((r) => ({ id: r.id, texto: r.texto })), { id: 'gestor_super', texto: 'Gestor superusuario' }];
const valorRol = (u: UsuarioGestion | null): string => (u?.es_superusuario ? 'gestor_super' : (u?.rol ?? 'tecnico'));
const textoRol = (u: UsuarioGestion): string => OPCIONES.find((x) => x.id === valorRol(u))?.texto ?? u.rol;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/** Contraseña aleatoria legible (sin letras que se confunden). */
export function generarClave(): string {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(b, (x) => letras[x % letras.length]).join('');
}

/** «gestor_super» → rol gestor + superusuario. */
function rolDe(v: string): { rol: UsuarioGestion['rol']; es_superusuario: boolean } {
  return v === 'gestor_super' ? { rol: 'gestor', es_superusuario: true } : { rol: v as UsuarioGestion['rol'], es_superusuario: false };
}

function campo(etiqueta: string, control: HTMLElement): HTMLElement {
  const c = el('label', 'ficha-campo');
  c.append(el('span', 'etiqueta-sec', etiqueta), control);
  return c;
}

export function montarUsuariosGestion(contenedor: HTMLElement, yo: string): void {
  const tarjeta = el('div', 'datos-tarjeta');
  const barra = el('div', 'datos-barra');
  const contador = el('span', 'nota datos-contador');
  const nuevo = el('button', 'btn btn-acento btn-mini');
  nuevo.type = 'button';
  nuevo.innerHTML = `<span style="display:inline-flex;margin-right:6px">${iconoMas(12)}</span>`;
  nuevo.append(document.createTextNode('Nuevo usuario'));
  const buscador = el('input', 'campo-texto');
  buscador.type = 'search';
  buscador.placeholder = 'Buscar por nombre, correo o entidad';
  buscador.setAttribute('aria-label', 'Buscar usuarios por nombre, correo o entidad');
  buscador.autocomplete = 'off';
  buscador.style.cssText = 'flex:1;min-width:180px;max-width:360px';
  barra.append(contador, buscador, nuevo);
  const marco = el('div', 'datos-tabla-marco');
  tarjeta.append(barra, marco);
  contenedor.append(tarjeta);

  let usuarios: UsuarioGestion[] = [];
  /** Sin tildes ni mayúsculas, para que «lopez» encuentre «López». */
  const norm = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  buscador.addEventListener('input', () => pintar(usuarios));

  async function cargar(): Promise<void> {
    marco.replaceChildren(el('p', 'nota', 'Cargando usuarios…'));
    try {
      usuarios = await listarUsuariosNube();
      pintar(usuarios);
    } catch (e) {
      marco.replaceChildren(el('p', 'nota', e instanceof Error ? e.message : String(e)));
    }
  }

  function pintar(todos: UsuarioGestion[]): void {
    const q = norm(buscador.value.trim());
    const lista = q ? todos.filter((u) => norm(`${u.nombre} ${u.email} ${textoEntidad(u)} ${u.entidad ?? ''} ${u.codigo ?? ''}`).includes(q)) : todos;
    contador.textContent = q ? `${lista.length} de ${todos.length} usuarios` : `${todos.length} usuario${todos.length === 1 ? '' : 's'}`;
    const t = el('table', 'datos-tabla');
    const cab = el('tr');
    for (const h of ['Nombre', 'Correo', 'Entidad', 'Código', 'Rol', 'Estado', '']) cab.append(el('th', undefined, h));
    const cabeza = el('thead');
    cabeza.append(cab);
    t.append(cabeza);
    const cuerpo = el('tbody');
    if (lista.length === 0) {
      marco.replaceChildren(el('p', 'nota', 'Ningún usuario coincide con la búsqueda.'));
      return;
    }
    for (const u of lista) {
      const f = el('tr');
      f.append(el('td', undefined, u.nombre), el('td', undefined, u.email), el('td', undefined, textoEntidad(u) || '—'), el('td', undefined, u.codigo ?? '—'));
      f.append(el('td', undefined, textoRol(u)));
      const estado = el('td');
      estado.append(el('span', `chip-estado ${u.activo && u.tiene_password ? 'enviada' : 'rechazada'}`, !u.activo ? 'Desactivado' : u.tiene_password ? 'Activo' : 'Sin contraseña'));
      f.append(estado);
      const acc = el('td');
      const b = el('button', 'btn-icono');
      b.type = 'button';
      b.title = `Editar a ${u.nombre}`;
      b.setAttribute('aria-label', b.title);
      b.innerHTML = iconoLapiz(16);
      b.addEventListener('click', () => abrirFormulario(u));
      acc.append(b);
      f.append(acc);
      cuerpo.append(f);
    }
    t.append(cuerpo);
    marco.replaceChildren(t);
  }

  function abrirFormulario(u: UsuarioGestion | null): void {
    const contenido = el('div', 'modal-cuerpo');
    contenido.style.cssText = 'display:flex;flex-direction:column;gap:12px;padding:4px 0';
    const correo = el('input', 'campo-texto');
    correo.type = 'email';
    correo.autocomplete = 'off';
    correo.value = u?.email ?? '';
    correo.disabled = u !== null;
    const nombre = el('input', 'campo-texto');
    nombre.value = u?.nombre ?? '';
    nombre.autocomplete = 'off';
    const entidad = el('select', 'campo-texto');
    entidad.append(new Option('Sin indicar', '', false, !u?.entidad));
    for (const e of ENTIDADES) entidad.append(new Option(e.texto, e.id, false, e.id === u?.entidad));
    const codigo = el('input', 'campo-texto');
    codigo.value = u?.codigo ?? '';
    codigo.maxLength = 3;
    codigo.autocomplete = 'off';
    codigo.spellcheck = false;
    codigo.placeholder = 'Sin asignar';
    codigo.style.textTransform = 'uppercase';
    const rol = el('select', 'campo-texto');
    for (const r of OPCIONES) rol.append(new Option(r.texto, r.id, false, r.id === valorRol(u)));
    rol.disabled = Boolean(u && u.email === yo);
    const clave = el('input', 'campo-texto');
    clave.type = 'text';
    clave.autocomplete = 'off';
    clave.placeholder = u ? 'Déjala en blanco para no cambiarla' : 'Mínimo 10 caracteres';
    clave.spellcheck = false;
    const generar = el('button', 'btn btn-suave btn-mini', 'Generar');
    generar.type = 'button';
    generar.addEventListener('click', () => (clave.value = generarClave()));
    const filaClave = el('div', 'fila-campo');
    filaClave.style.cssText = 'display:flex;gap:8px;align-items:center';
    filaClave.append(clave, generar);
    const activo = el('input');
    activo.type = 'checkbox';
    activo.checked = u?.activo ?? true;
    activo.disabled = Boolean(u && u.email === yo);
    const filaActivo = el('label', 'filtro-check');
    filaActivo.append(activo, el('span', undefined, 'Usuario activo (puede entrar)'));
    const error = el('div', 'login-error');
    error.hidden = true;
    const nota = el('p', 'nota', 'Anota la contraseña: no se puede volver a ver. Si se olvida, se pone una nueva. Al cambiarla se cierran las sesiones de ese usuario.');

    contenido.append(campo('Correo', correo), campo('Nombre', nombre), campo('Entidad', entidad), campo('Código (3 letras o números)', codigo), campo('Rol', rol), campo(u ? 'Nueva contraseña' : 'Contraseña', filaClave));
    if (u) contenido.append(filaActivo);
    contenido.append(nota, error);

    const m = abrirModal({
      etiqueta: 'Usuarios',
      titulo: u ? 'Editar usuario' : 'Nuevo usuario',
      contenido,
      botones: [
        { texto: 'Cancelar' },
        {
          texto: u ? 'Guardar' : 'Crear usuario',
          clase: 'acento',
          alPulsar: async (cerrar, boton) => {
            error.hidden = true;
            if (!nombre.value.trim() || (!u && !correo.value.trim())) return void ((error.textContent = 'Escribe el correo y el nombre.'), (error.hidden = false));
            if ((!u || clave.value) && (clave.value.length < 10 || clave.value.length > 200)) return void ((error.textContent = 'La contraseña debe tener entre 10 y 200 caracteres (puedes pulsar «Generar»).'), (error.hidden = false));
            const cod = codigo.value.trim().toUpperCase();
            if (cod && !/^[A-Z0-9]{3}$/.test(cod)) return void ((error.textContent = 'El código debe tener exactamente 3 caracteres: letras sin tilde o números.'), (error.hidden = false));
            boton.disabled = true;
            try {
              if (!u) {
                await crearUsuarioNube({ email: correo.value.trim(), nombre: nombre.value.trim(), entidad: (entidad.value || null) as Entidad | null, codigo: cod || null, ...rolDe(rol.value), password: clave.value });
              } else {
                const cambios: Parameters<typeof actualizarUsuarioNube>[1] = {};
                if (nombre.value.trim() !== u.nombre) cambios.nombre = nombre.value.trim();
                if ((entidad.value || null) !== (u.entidad ?? null)) cambios.entidad = (entidad.value || null) as Entidad | null;
                if ((cod || null) !== (u.codigo ?? null)) cambios.codigo = cod || null;
                if (!rol.disabled && rol.value !== valorRol(u)) Object.assign(cambios, rolDe(rol.value));
                if (!activo.disabled && activo.checked !== u.activo) cambios.activo = activo.checked;
                if (clave.value) cambios.password = clave.value;
                if (Object.keys(cambios).length === 0) return cerrar();
                await actualizarUsuarioNube(u.email, cambios);
              }
              cerrar();
              mostrarAviso(u ? 'Usuario actualizado.' : 'Usuario creado.');
              void cargar();
            } catch (e) {
              error.textContent = e instanceof Error ? e.message : String(e);
              error.hidden = false;
              boton.disabled = false;
            }
          },
        },
      ],
    });
    void m;
    (u ? nombre : correo).focus();
  }

  nuevo.addEventListener('click', () => abrirFormulario(null));
  void cargar();
}
