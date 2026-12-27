import { puede } from '@/domain/permisos';
import { apiLlamar } from './cliente';

/**
 * Alertas (API 0.20.0). `alertasPendientes()` es la lista del usuario actual; la web (campana) y el móvil (sección de Fichas)
 * se suscriben con `suscribirAlertas`. Borrar una alerta NUNCA borra la ficha. Si no hay conexión se conserva la última lista.
 */
export interface AlertaNube {
  id: string;
  id_registro: string;
  regla: string;
  operador: string;
  valor: number | null;
  umbral: number | null;
  creada_en: string;
  nombre_punto: string | null;
  tecnico: string | null;
  lat: number | null;
  lon: number | null;
  fecha_hora: string | null;
  id_formulario: string;
  /** Qué disparó la alerta (especie y densidad de la fila). */
  detalle?: string | null;
}
export interface Umbral {
  id_formulario: string;
  pregunta: string;
  operador: string;
  umbral: number;
}
export interface CondicionRegla {
  campo: 'densidad' | 'especie';
  operador: '>' | '>=' | '<' | '<=' | '=';
  valor_numero: number | null;
  valor_texto: string | null;
}
export interface Regla {
  id_regla: number | null;
  nombre: string;
  id_formulario: string;
  /** Y = se cumplen todas las condiciones; O = basta una. */
  combinador: 'Y' | 'O';
  condiciones: CondicionRegla[];
  activa: boolean;
}
export interface Destinatario {
  email: string;
  nombre: string;
  rol: string;
  activo: boolean;
  por_correo: boolean;
  por_push: boolean;
  /** Ids de las reglas a las que está suscrito. */
  reglas_suscritas: number[];
}
export interface FormularioConCampos {
  id_formulario: string;
  nombre: string;
  densidad: boolean;
  especies: Array<{ codigo: string; etiqueta: string; grupo: string }>;
}
export interface ConfigAlertas {
  reglas: Regla[];
  destinatarios: Destinatario[];
  formularios: FormularioConCampos[];
}

// ── Lista del usuario ──
let lista: AlertaNube[] = [];
const oyentes = new Set<() => void>();
const avisar = (): void => oyentes.forEach((f) => f());

export const alertasPendientes = (): AlertaNube[] => lista;
export function suscribirAlertas(fn: () => void): () => void {
  oyentes.add(fn);
  return () => void oyentes.delete(fn);
}

export async function refrescarAlertas(): Promise<void> {
  if (!puede('ver_alertas')) return; // sin permiso no se pregunta al servidor
  try {
    const r = await apiLlamar<{ alertas: AlertaNube[] }>('GET', '/alertas', undefined, 20_000);
    lista = r.alertas;
    avisar();
  } catch {
    /* sin conexión o sin sesión: se queda la última lista */
  }
}

/** Descarta una alerta (desaparece al momento; si el servidor falla, vuelve). */
export async function descartarAlerta(id: string): Promise<void> {
  const antes = lista;
  lista = lista.filter((a) => a.id !== id);
  avisar();
  try {
    await apiLlamar<unknown>('DELETE', `/alertas/${id}`, undefined, 20_000);
  } catch (e) {
    lista = antes;
    avisar();
    throw new Error('No se pudo borrar la alerta. Revisa la conexión.');
  }
}

export async function descartarTodasAlertas(): Promise<void> {
  const antes = lista;
  lista = [];
  avisar();
  try {
    await apiLlamar<unknown>('DELETE', '/alertas', undefined, 20_000);
  } catch {
    lista = antes;
    avisar();
    throw new Error('No se pudieron borrar las alertas. Revisa la conexión.');
  }
}

let iniciado = false;
/** Carga las alertas ya y las vuelve a pedir cada 2 minutos, al volver a la pestaña y al recuperar la conexión. */
export function iniciarAlertas(): void {
  if (iniciado) return;
  iniciado = true;
  void refrescarAlertas();
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    void refrescarAlertas();
    void cargarUmbrales();
  }, 120_000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void refrescarAlertas());
  window.addEventListener('online', () => void refrescarAlertas());
}

// ── Umbrales (el móvil pinta en rojo el campo que cumple una regla; sirven también sin conexión) ──
const CLAVE_UMBRALES = 'spcam.alertas.umbrales';
let umbrales: Umbral[] = [];
try {
  umbrales = JSON.parse(localStorage.getItem(CLAVE_UMBRALES) ?? '[]') as Umbral[];
} catch {
  umbrales = [];
}

export async function cargarUmbrales(): Promise<void> {
  try {
    const r = await apiLlamar<{ umbrales: Umbral[] }>('GET', '/alertas-umbrales', undefined, 20_000);
    umbrales = r.umbrales;
    try {
      localStorage.setItem(CLAVE_UMBRALES, JSON.stringify(umbrales));
    } catch {
      /* sin almacenamiento: se usa en memoria */
    }
  } catch {
    /* se mantiene la última copia */
  }
}

/** La regla que cumple este valor (o null). */
export function reglaQueSupera(id_formulario: string, pregunta: string, valor: unknown): Umbral | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return null;
  for (const u of umbrales) {
    if (u.id_formulario !== id_formulario || u.pregunta !== pregunta) continue;
    const ok = u.operador === '>' ? valor > u.umbral : u.operador === '>=' ? valor >= u.umbral : u.operador === '<' ? valor < u.umbral : valor <= u.umbral;
    if (ok) return u;
  }
  return null;
}

// ── Configuración (solo gestor) ──
export const cargarConfigAlertas = (): Promise<ConfigAlertas> => apiLlamar<ConfigAlertas>('GET', '/alertas-config', undefined, 30_000);
export const guardarReglaAlerta = (r: Omit<Regla, 'id_regla'> & { id_regla: number | null }): Promise<{ id_regla: number }> =>
  apiLlamar<{ id_regla: number }>('PUT', '/alertas-reglas', r, 30_000);
export const borrarReglaAlerta = (id: number): Promise<unknown> => apiLlamar<unknown>('DELETE', `/alertas-reglas?id=${id}`, undefined, 30_000);
export const guardarDestinatarioAlerta = (d: { email: string; activo: boolean; por_correo: boolean; por_push: boolean; reglas_suscritas?: number[] }): Promise<unknown> =>
  apiLlamar<unknown>('PUT', '/alertas-destinatarios', d, 30_000);
