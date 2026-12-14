/**
 * Puertas de permisos. Cada función de la app pregunta `puede('...')` antes de mostrarse o actuar.
 *
 * HOY todo está abierto ("sí" para todos los perfiles): así la app se comporta como la app completa
 * mientras se construye. Con el login, los permisos concedidos los da el servidor (tabla rol_permisos de SQL,
 * vía GET /api/yo) y esta tabla solo se usa en modo desarrollo (sin login). Se cerrará al final.
 * Regla: lo que no esté en la tabla, o no se pueda determinar, queda DENEGADO.
 */
export type Perfil = 'tecnico' | 'colaborador' | 'gestor';

export const PERMISOS = [
  'grabar_recorridos',
  'ver_recorridos_guardados',
  'ver_mi_ubicacion',
  'crear_controles',
  'usar_herramientas',
  'cambiar_mapa_base',
  'ver_capas_tematicas',
  'configurar_capas_precargadas',
  'ver_capas_proyecto',
  'anadir_capas_proyecto',
  'eliminar_capas_proyecto',
  'editar_capas_proyecto',
  'descargar_capas_proyecto',
  'sincronizar_capas_proyecto',
  'compartir_capas_proyecto',
  // Web del gestor: pestañas y secciones de gestión
  'ver_pestana_mapa',
  'ver_pestana_datos',
  'ver_pestana_gestion',
  'gestionar_roles',
  'asignar_formularios',
  'editar_formularios',
  // App del técnico: fichas de muestreo (formularios asignados)
  'rellenar_formularios',
  // Controles: unir puntos en un polígono de control (crear, ver, deshacer)
  'fusionar_controles',
] as const;
export type Permiso = (typeof PERMISOS)[number];

const TODOS: Record<Perfil, boolean> = { tecnico: true, colaborador: true, gestor: true };

const TABLA: Record<Permiso, Record<Perfil, boolean>> = {
  grabar_recorridos: { ...TODOS },
  ver_recorridos_guardados: { ...TODOS },
  ver_mi_ubicacion: { ...TODOS },
  crear_controles: { ...TODOS },
  usar_herramientas: { ...TODOS },
  cambiar_mapa_base: { ...TODOS },
  ver_capas_tematicas: { ...TODOS },
  configurar_capas_precargadas: { ...TODOS },
  ver_capas_proyecto: { ...TODOS },
  anadir_capas_proyecto: { ...TODOS },
  eliminar_capas_proyecto: { ...TODOS },
  editar_capas_proyecto: { ...TODOS },
  descargar_capas_proyecto: { ...TODOS },
  sincronizar_capas_proyecto: { ...TODOS },
  compartir_capas_proyecto: { ...TODOS },
  ver_pestana_mapa: { ...TODOS },
  ver_pestana_datos: { ...TODOS },
  ver_pestana_gestion: { ...TODOS },
  gestionar_roles: { ...TODOS },
  asignar_formularios: { ...TODOS },
  editar_formularios: { ...TODOS },
  rellenar_formularios: { ...TODOS },
  fusionar_controles: { ...TODOS },
};

// Hasta que exista el login, el perfil depende del destino de build.
let perfilActual: Perfil | null =
  typeof __DESTINO__ !== 'undefined' ? (__DESTINO__ === 'gestor' ? 'gestor' : 'tecnico') : null;

export function fijarPerfil(perfil: Perfil | null): void {
  perfilActual = perfil;
}

// Permisos concedidos por el servidor (null = modo desarrollo, sin login: vale la tabla de arriba).
let concedidos: ReadonlySet<string> | null = null;

export function fijarPermisosServidor(permisos: readonly string[] | null): void {
  concedidos = permisos === null ? null : new Set(permisos);
}

export function puede(permiso: Permiso): boolean {
  if (concedidos) return concedidos.has(permiso);
  if (!perfilActual) return false;
  return TABLA[permiso]?.[perfilActual] === true;
}
