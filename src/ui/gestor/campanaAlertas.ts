import { alertasPendientes, descartarAlerta, descartarTodasAlertas, suscribirAlertas, type AlertaNube } from '@/data/api/alertasApi';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoCampana, iconoCerrar } from '@/ui/shared/iconos';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const fmtNum = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const fmtFecha = (iso: string): string => new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Texto corto de una alerta: «Densidad anormal · 32,5 (umbral > 20)». */
export function resumenAlerta(a: AlertaNube): string {
  if (a.detalle) return `${a.regla} · ${a.detalle}`;
  const v = a.valor === null ? '' : fmtNum.format(a.valor);
  const u = a.umbral === null ? '' : ` (umbral ${a.operador} ${fmtNum.format(a.umbral)})`;
  return `${a.regla}${v ? ` · ${v}` : ''}${u}`;
}
export function detalleAlerta(a: AlertaNube): string {
  return [a.nombre_punto, a.tecnico, fmtFecha(a.creada_en)].filter(Boolean).join(' · ');
}

/**
 * Campana de la barra superior (a la izquierda del engranaje): contador de alertas pendientes y una lista desplegable.
 * Tocar una alerta lleva al control en el mapa (abre su ficha); la X borra solo la alerta, nunca la ficha.
 */
export function montarCampana(anclaje: HTMLElement, alIr: (idRegistro: string) => void): void {
  const boton = el('button', 'seg-opcion g-tab g-campana');
  boton.type = 'button';
  boton.setAttribute('aria-label', 'Alertas');
  boton.setAttribute('aria-expanded', 'false');
  boton.title = 'Alertas';
  boton.innerHTML = iconoCampana(16);
  const cuenta = el('span', 'campana-cuenta');
  cuenta.hidden = true;
  boton.append(cuenta);
  const panel = el('div', 'campana-panel');
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Alertas');
  anclaje.append(boton, panel);

  const cerrar = (): void => {
    panel.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
  };
  const fallo = (e: unknown): void => mostrarAviso(e instanceof Error ? e.message : 'No se pudo completar la acción.', 'error');

  function pintar(): void {
    const lista = alertasPendientes();
    cuenta.hidden = lista.length === 0;
    cuenta.textContent = lista.length > 99 ? '99+' : String(lista.length);
    boton.setAttribute('aria-label', lista.length ? `Alertas: ${lista.length} pendientes` : 'Alertas');
    panel.replaceChildren();
    const cab = el('div', 'campana-cab');
    cab.append(el('strong', undefined, lista.length ? `Alertas · ${lista.length}` : 'Alertas'));
    if (lista.length > 1) {
      const todas = el('button', 'btn btn-suave btn-mini', 'Borrar todas');
      todas.type = 'button';
      todas.addEventListener('click', () => void descartarTodasAlertas().catch(fallo));
      cab.append(todas);
    }
    panel.append(cab);
    if (lista.length === 0) {
      panel.append(el('p', 'nota campana-vacia', 'No hay alertas pendientes.'));
      return;
    }
    const ul = el('div', 'campana-lista');
    for (const a of lista) {
      const fila = el('div', 'campana-fila');
      const ir = el('button', 'campana-ir');
      ir.type = 'button';
      ir.append(el('span', 'campana-titulo', resumenAlerta(a)), el('span', 'nota', detalleAlerta(a)), el('span', 'campana-enlace', 'Ir al control'));
      ir.addEventListener('click', () => {
        cerrar();
        alIr(a.id_registro);
      });
      const x = el('button', 'btn-icono');
      x.type = 'button';
      x.title = 'Borrar la alerta (no borra el control)';
      x.setAttribute('aria-label', 'Borrar la alerta');
      x.innerHTML = iconoCerrar(16);
      x.addEventListener('click', () => void descartarAlerta(a.id).catch(fallo));
      fila.append(ir, x);
      ul.append(fila);
    }
    panel.append(ul, el('p', 'nota campana-pie', 'Borrar una alerta no borra el control.'));
  }

  boton.addEventListener('click', () => {
    const abrir = panel.hidden;
    panel.hidden = !abrir;
    boton.setAttribute('aria-expanded', String(abrir));
  });
  document.addEventListener('pointerdown', (ev) => {
    if (!panel.hidden && !anclaje.contains(ev.target as Node)) cerrar();
  });
  document.addEventListener('keydown', (ev) => ev.key === 'Escape' && !panel.hidden && cerrar());
  suscribirAlertas(pintar);
  pintar();
}
