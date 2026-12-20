import { puede, type Permiso } from '@/domain/permisos';
import { usuarioActual } from '@/domain/sesion';
import { iconoCampana, iconoCandado, iconoEditorFichas, iconoFicha, iconoUsuarios } from '@/ui/shared/iconos';
import { montarAlertasGestion } from './alertasGestion';
import { montarAsignacionesGestion } from './asignacionesGestion';
import { montarPermisosGestion } from './permisosGestion';
import { montarUsuariosGestion } from './usuariosGestion';
import { estadoVacio } from './vacio';

interface Seccion {
  id: string;
  rotulo: string;
  icono: string;
  permiso: Permiso;
  titulo: string;
  texto: string;
  /** Solo la ve un superusuario (el servidor lo vuelve a comprobar) */
  soloSuperusuario?: boolean;
}

const SECCIONES: Seccion[] = [
  {
    id: 'roles',
    rotulo: 'Usuarios y roles',
    icono: iconoUsuarios(16),
    permiso: 'gestionar_roles',
    titulo: 'Usuarios y roles',
    texto: 'Aquí podrás dar de alta usuarios y cambiar su rol (técnico, colaborador, gestor).',
    soloSuperusuario: true,
  },
  {
    id: 'permisos',
    rotulo: 'Permisos por rol',
    icono: iconoCandado(16),
    permiso: 'gestionar_roles',
    titulo: 'Permisos por rol',
    texto: 'Aquí podrás elegir qué puede hacer cada rol.',
    soloSuperusuario: true,
  },
  {
    id: 'asignacion',
    rotulo: 'Formularios y técnicos',
    icono: iconoFicha(16),
    permiso: 'asignar_formularios',
    titulo: 'Formularios y técnicos',
    texto: 'Aquí podrás elegir qué formularios tiene disponibles cada técnico.',
  },
  {
    id: 'alertas',
    rotulo: 'Alertas',
    icono: iconoCampana(16),
    permiso: 'gestionar_alertas',
    titulo: 'Alertas',
    texto: 'Aquí podrás elegir qué condiciones lanzan una alerta y quién la recibe.',
  },
  {
    id: 'editor',
    rotulo: 'Editor de formularios',
    icono: iconoEditorFichas(16),
    permiso: 'editar_formularios',
    titulo: 'Editor de formularios',
    texto: 'Aquí podrás crear y modificar formularios (cada cambio genera una versión nueva).',
  },
];

/** Pestaña «Gestión»: usuarios y roles, asignación de formularios y editor de formularios (por ahora vacíos). */
export function montarVistaGestion(): HTMLElement {
  const vista = document.createElement('main');
  vista.className = 'g-vista';
  vista.innerHTML = `
    <div class="g-pagina g-gestion">
      <nav class="g-nav" aria-label="Gestión"></nav>
      <section class="g-tarjeta g-gestion-contenido"></section>
    </div>`;
  const nav = vista.querySelector<HTMLElement>('.g-nav')!;
  const contenido = vista.querySelector<HTMLElement>('.g-gestion-contenido')!;

  const disponibles = SECCIONES.filter((s) => puede(s.permiso) && (!s.soloSuperusuario || usuarioActual().esSuperusuario));
  const botones = new Map<string, HTMLButtonElement>();

  const mostrar = (s: Seccion): void => {
    for (const [id, b] of botones) b.setAttribute('aria-pressed', String(id === s.id));
    contenido.replaceChildren();
    const cab = document.createElement('h1');
    cab.className = 'g-titulo';
    cab.textContent = s.titulo;
    contenido.append(cab);
    if (s.id === 'permisos') return montarPermisosGestion(contenido);
    if (s.id === 'roles') return montarUsuariosGestion(contenido, usuarioActual().email);
    if (s.id === 'alertas') return montarAlertasGestion(contenido);
    if (s.id === 'asignacion') return montarAsignacionesGestion(contenido);
    contenido.append(estadoVacio({ icono: s.icono.replace(/width="\d+"/, 'width="28"').replace(/height="\d+"/, 'height="28"'), titulo: 'Sin configurar todavía', texto: s.texto }));
  };

  for (const s of disponibles) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'g-nav-boton';
    b.innerHTML = `${s.icono}<span>${s.rotulo}</span>`;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => mostrar(s));
    nav.append(b);
    botones.set(s.id, b);
  }
  if (disponibles[0]) mostrar(disponibles[0]);
  document.body.append(vista);
  return vista;
}
