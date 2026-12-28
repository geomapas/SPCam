/**
 * Puertas de permisos. Cada función de la app pregunta `puede('...')` antes de mostrarse o actuar.
 *
 * Con el login, los permisos concedidos los da el servidor (tabla rol_permisos de SQL, vía GET /api/yo; el superusuario
 * los tiene todos) y el servidor los vuelve a comprobar en cada petición. Esta tabla solo se usa en modo desarrollo
 * (sin login) y refleja la tabla acordada de db/023_permisos_por_rol.sql.
 * Regla: lo que no esté en la tabla, o no se pueda determinar, queda DENEGADO.
 */
export type Perfil = 'tecnico' | 'colaborador' | 'gestor';

export const PERMISOS = [
  'grabar_recorridos',
  'ver_mi_ubicacion',
  'crear_controles',
  'usar_herramienta_medir',
  'usar_herramienta_consulta',
  'cambiar_mapa_base',
  'ver_capas_tematicas',
  'configurar_capas_precargadas',
  'descargar_mapa_offline',
  'ver_recorridos_guardados',
  'ver_recorridos_de_otros',
  'ver_posiciones_otros',
  'eliminar_recorridos',
  'exportar_recorridos',
  'ver_capas_proyecto',
  'anadir_capas_proyecto',
  'editar_capas_proyecto',
  'eliminar_capas_proyecto',
  'descargar_capas_proyecto',
  'sincronizar_capas_proyecto',
  'compartir_capas_proyecto',
  'rellenar_formularios',
  'ver_fichas_propias',
  'ver_fichas_de_todos',
  'ver_ventana_completa_fechas',
  'ver_detalle_ficha',
  'editar_fichas_ajenas',
  'eliminar_fichas',
  'restaurar_fichas',
  'validar_fichas',
  'reabrir_fichas',
  'ver_historial_ficha',
  'fusionar_controles',
  'ver_pestana_mapa',
  'ver_pestana_datos',
  'ver_pestana_gestion',
  'exportar_datos_csv',
  'exportar_datos_shp',
  'descargar_informes',
  'descargar_fotos',
  'gestionar_roles',
  'asignar_formularios',
  'editar_formularios',
  'ver_alertas',
  'gestionar_alertas',
] as const;
export type Permiso = (typeof PERMISOS)[number];

/** Catálogo para la pantalla Gestión → Roles: sección, nombre y descripción de cada permiso. */
export interface InfoPermiso {
  codigo: Permiso;
  seccion: string;
  nombre: string;
  descripcion: string;
  /** Solo lo tiene el superusuario (se asigna por SQL): no se puede dar a un rol. */
  soloSuperusuario: boolean;
}
export const CATALOGO_PERMISOS: readonly InfoPermiso[] = [
  {codigo: "grabar_recorridos", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Grabar recorridos (track GPS)", descripcion: "Botón de grabar el recorrido que haces andando/conduciendo.", soloSuperusuario: false},
  {codigo: "ver_mi_ubicacion", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Ver mi ubicación en el mapa", descripcion: "Punto azul y botón de centrar en mi posición.", soloSuperusuario: false},
  {codigo: "crear_controles", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Crear controles (botón + Control)", descripcion: "Marcar un punto nuevo de control/prospección en el mapa.", soloSuperusuario: false},
  {codigo: "usar_herramienta_medir", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Herramienta Medir", descripcion: "Medir distancias y áreas en el mapa.", soloSuperusuario: false},
  {codigo: "usar_herramienta_consulta", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Herramienta Consulta", descripcion: "Consultar la información de lo que hay bajo un punto del mapa.", soloSuperusuario: false},
  {codigo: "cambiar_mapa_base", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Cambiar el mapa de fondo", descripcion: "Ortofoto, callejero… (en Ajustes).", soloSuperusuario: false},
  {codigo: "ver_capas_tematicas", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Ver capas temáticas", descripcion: "Capas de información (WMS, etc.) en el panel Capas.", soloSuperusuario: false},
  {codigo: "configurar_capas_precargadas", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Configurar capas precargadas", descripcion: "Elegir qué capas precargadas aparecen por defecto.", soloSuperusuario: false},
  {codigo: "descargar_mapa_offline", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Descargar mapa para usar sin cobertura", descripcion: "Bajar la ortofoto de una zona al dispositivo.", soloSuperusuario: false},
  {codigo: "ver_recorridos_guardados", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Ver recorridos guardados", descripcion: "Ver en el mapa los tracks ya grabados.", soloSuperusuario: false},
  {codigo: "ver_recorridos_de_otros", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Ver los recorridos de otros técnicos", descripcion: "Además de los míos, ver los de los demás.", soloSuperusuario: false},
  {codigo: "ver_posiciones_otros", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Ver la capa de posiciones de otros técnicos", descripcion: "Tener activa la capa de posiciones de otros técnicos", soloSuperusuario: false},
  {codigo: "eliminar_recorridos", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Eliminar recorridos", descripcion: "Borrar un track desde su ventana emergente.", soloSuperusuario: false},
  {codigo: "exportar_recorridos", seccion: "MAPA Y CAMPO (móvil y web)", nombre: "Exportar recorridos (SHP)", descripcion: "Descargar los tracks filtrados como shapefile.", soloSuperusuario: false},
  {codigo: "ver_capas_proyecto", seccion: "CAPAS DE PROYECTO", nombre: "Ver capas de proyecto", descripcion: "Ver las capas propias del proyecto.", soloSuperusuario: false},
  {codigo: "anadir_capas_proyecto", seccion: "CAPAS DE PROYECTO", nombre: "Añadir capas de proyecto", descripcion: "Crear o importar una capa.", soloSuperusuario: false},
  {codigo: "editar_capas_proyecto", seccion: "CAPAS DE PROYECTO", nombre: "Editar capas de proyecto", descripcion: "Modificar geometrías y datos de una capa.", soloSuperusuario: false},
  {codigo: "eliminar_capas_proyecto", seccion: "CAPAS DE PROYECTO", nombre: "Eliminar capas de proyecto", descripcion: "Borrar una capa.", soloSuperusuario: false},
  {codigo: "descargar_capas_proyecto", seccion: "CAPAS DE PROYECTO", nombre: "Descargar capas de proyecto", descripcion: "Bajarlas al dispositivo para usarlas sin conexión.", soloSuperusuario: false},
  {codigo: "sincronizar_capas_proyecto", seccion: "CAPAS DE PROYECTO", nombre: "Sincronizar capas con la nube", descripcion: "Subir/bajar cambios de capas.", soloSuperusuario: false},
  {codigo: "compartir_capas_proyecto", seccion: "CAPAS DE PROYECTO", nombre: "Compartir capas con otros usuarios", descripcion: "Decidir quién ve cada capa.", soloSuperusuario: false},
  {codigo: "rellenar_formularios", seccion: "FICHAS Y CONTROLES", nombre: "Rellenar y guardar fichas", descripcion: "Abrir una ficha, rellenarla, guardarla y confirmarla.", soloSuperusuario: false},
  {codigo: "ver_fichas_propias", seccion: "FICHAS Y CONTROLES", nombre: "Ver mis fichas y controles", descripcion: "Las que he creado yo / me han asignado.", soloSuperusuario: false},
  {codigo: "ver_fichas_de_todos", seccion: "FICHAS Y CONTROLES", nombre: "Ver las fichas y controles de todos", descripcion: "Las de cualquier técnico.", soloSuperusuario: false},
  {codigo: "ver_ventana_completa_fechas", seccion: "FICHAS Y CONTROLES", nombre: "Ver más allá de la ventana de fechas", descripcion: "Saltarse el límite de los últimos 7 días del mapa.", soloSuperusuario: false},
  {codigo: "ver_detalle_ficha", seccion: "FICHAS Y CONTROLES", nombre: "Ver el detalle de una ficha (solo lectura)", descripcion: "Abrir la ficha desde el mapa, Fichas o una alerta.", soloSuperusuario: false},
  {codigo: "editar_fichas_ajenas", seccion: "FICHAS Y CONTROLES", nombre: "Editar fichas de otros técnicos", descripcion: "Corregir una ficha creada por otro.", soloSuperusuario: false},
  {codigo: "eliminar_fichas", seccion: "FICHAS Y CONTROLES", nombre: "Eliminar fichas", descripcion: "Borrar (a papelera) una ficha.", soloSuperusuario: false},
  {codigo: "restaurar_fichas", seccion: "FICHAS Y CONTROLES", nombre: "Restaurar fichas eliminadas", descripcion: "Recuperar una ficha de la papelera.", soloSuperusuario: false},
  {codigo: "validar_fichas", seccion: "FICHAS Y CONTROLES", nombre: "Validar fichas (Completa → Validada)", descripcion: "Individual o por lotes desde Datos.", soloSuperusuario: false},
  {codigo: "reabrir_fichas", seccion: "FICHAS Y CONTROLES", nombre: "Reabrir fichas (Validada → Completa)", descripcion: "Volver una ficha validada a Completa.", soloSuperusuario: false},
  {codigo: "ver_historial_ficha", seccion: "FICHAS Y CONTROLES", nombre: "Ver el historial de cambios de una ficha", descripcion: "Quién cambió qué y cuándo.", soloSuperusuario: false},
  {codigo: "fusionar_controles", seccion: "FICHAS Y CONTROLES", nombre: "Fusionar / unir controles", descripcion: "Agrupar puntos de control en uno.", soloSuperusuario: false},
  {codigo: "ver_pestana_mapa", seccion: "PESTAÑAS DE LA WEB", nombre: "Pestaña Mapa", descripcion: "Acceso a la pestaña Mapa de la web de escritorio.", soloSuperusuario: false},
  {codigo: "ver_pestana_datos", seccion: "PESTAÑAS DE LA WEB", nombre: "Pestaña Datos", descripcion: "Tabla de controles con filtros y orden.", soloSuperusuario: false},
  {codigo: "ver_pestana_gestion", seccion: "PESTAÑAS DE LA WEB", nombre: "Pestaña Gestión", descripcion: "Acceso al área de gestión.", soloSuperusuario: true},
  {codigo: "exportar_datos_csv", seccion: "PESTAÑAS DE LA WEB", nombre: "Exportar controles a CSV", descripcion: "Botones 'Exportar CSV' y 'Exportar controles CSV'.", soloSuperusuario: false},
  {codigo: "exportar_datos_shp", seccion: "PESTAÑAS DE LA WEB", nombre: "Exportar controles a SHP", descripcion: "Botón 'Exportar SHP' de la pestaña Datos.", soloSuperusuario: false},
  {codigo: "descargar_informes", seccion: "PESTAÑAS DE LA WEB", nombre: "Descargar informe (PDF)", descripcion: "Botón 'Informe PDF' de la pestaña Datos: resumen visual por técnico, formulario y día de lo filtrado.", soloSuperusuario: false},
  {codigo: "descargar_fotos", seccion: "PESTAÑAS DE LA WEB", nombre: "Descargar fotos", descripcion: "Opción 'Fotos' del botón Descargas de la pestaña Datos: zip con las fotos de lo filtrado (y botón de descarga en el detalle de una ficha).", soloSuperusuario: false},
  {codigo: "gestionar_roles", seccion: "GESTIÓN", nombre: "Roles, permisos y usuarios", descripcion: "Esta pantalla y el alta/edición de usuarios. Solo superusuario.", soloSuperusuario: true},
  {codigo: "asignar_formularios", seccion: "GESTIÓN", nombre: "Asignar formularios a usuarios", descripcion: "Quién puede rellenar qué formulario.", soloSuperusuario: true},
  {codigo: "editar_formularios", seccion: "GESTIÓN", nombre: "Editar formularios", descripcion: "Cambiar preguntas y bloques.", soloSuperusuario: true},
  {codigo: "ver_alertas", seccion: "GESTIÓN", nombre: "Ver alertas (campanita y sección Alertas)", descripcion: "Recibir y consultar las alertas.", soloSuperusuario: false},
  {codigo: "gestionar_alertas", seccion: "GESTIÓN", nombre: "Configurar reglas y destinatarios de alertas", descripcion: "Umbrales, quién recibe correo.", soloSuperusuario: true},
];

// Modo desarrollo (sin login). El gestor de desarrollo tiene también los permisos «solo superusuario».
const TABLA: Record<Permiso, Record<Perfil, boolean>> = {
  grabar_recorridos: { tecnico: true, colaborador: false, gestor: true },
  ver_mi_ubicacion: { tecnico: true, colaborador: true, gestor: true },
  crear_controles: { tecnico: true, colaborador: true, gestor: true },
  usar_herramienta_medir: { tecnico: true, colaborador: false, gestor: true },
  usar_herramienta_consulta: { tecnico: true, colaborador: false, gestor: true },
  cambiar_mapa_base: { tecnico: true, colaborador: true, gestor: true },
  ver_capas_tematicas: { tecnico: true, colaborador: false, gestor: true },
  configurar_capas_precargadas: { tecnico: true, colaborador: false, gestor: true },
  descargar_mapa_offline: { tecnico: true, colaborador: false, gestor: true },
  ver_recorridos_guardados: { tecnico: true, colaborador: false, gestor: true },
  ver_recorridos_de_otros: { tecnico: false, colaborador: false, gestor: true },
  ver_posiciones_otros: { tecnico: false, colaborador: false, gestor: true },
  eliminar_recorridos: { tecnico: false, colaborador: false, gestor: true },
  exportar_recorridos: { tecnico: false, colaborador: false, gestor: true },
  ver_capas_proyecto: { tecnico: true, colaborador: false, gestor: true },
  anadir_capas_proyecto: { tecnico: true, colaborador: false, gestor: true },
  editar_capas_proyecto: { tecnico: true, colaborador: false, gestor: true },
  eliminar_capas_proyecto: { tecnico: true, colaborador: false, gestor: true },
  descargar_capas_proyecto: { tecnico: true, colaborador: false, gestor: true },
  sincronizar_capas_proyecto: { tecnico: true, colaborador: false, gestor: true },
  compartir_capas_proyecto: { tecnico: true, colaborador: false, gestor: true },
  rellenar_formularios: { tecnico: true, colaborador: true, gestor: true },
  ver_fichas_propias: { tecnico: true, colaborador: true, gestor: true },
  ver_fichas_de_todos: { tecnico: false, colaborador: false, gestor: true },
  ver_ventana_completa_fechas: { tecnico: false, colaborador: false, gestor: true },
  ver_detalle_ficha: { tecnico: true, colaborador: true, gestor: true },
  editar_fichas_ajenas: { tecnico: false, colaborador: false, gestor: true },
  eliminar_fichas: { tecnico: true, colaborador: false, gestor: true },
  restaurar_fichas: { tecnico: false, colaborador: false, gestor: true },
  validar_fichas: { tecnico: false, colaborador: false, gestor: true },
  reabrir_fichas: { tecnico: false, colaborador: false, gestor: true },
  ver_historial_ficha: { tecnico: false, colaborador: false, gestor: true },
  fusionar_controles: { tecnico: true, colaborador: false, gestor: true },
  ver_pestana_mapa: { tecnico: true, colaborador: false, gestor: true },
  ver_pestana_datos: { tecnico: false, colaborador: false, gestor: true },
  ver_pestana_gestion: { tecnico: false, colaborador: false, gestor: true },
  exportar_datos_csv: { tecnico: false, colaborador: false, gestor: true },
  exportar_datos_shp: { tecnico: false, colaborador: false, gestor: true },
  descargar_informes: { tecnico: false, colaborador: false, gestor: true },
  descargar_fotos: { tecnico: false, colaborador: false, gestor: true },
  gestionar_roles: { tecnico: false, colaborador: false, gestor: true },
  asignar_formularios: { tecnico: false, colaborador: false, gestor: true },
  editar_formularios: { tecnico: false, colaborador: false, gestor: true },
  ver_alertas: { tecnico: false, colaborador: false, gestor: true },
  gestionar_alertas: { tecnico: false, colaborador: false, gestor: true },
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

/** ¿Tiene alguno de estos permisos? */
export function puedeAlguno(...permisos: Permiso[]): boolean {
  return permisos.some((p) => puede(p));
}
