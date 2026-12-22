import type { OpcionesFiltro, ResumenRegistro } from '@/data/api/lecturaApi';
import { criteriosActivos } from '@/domain/formularios/filtroEspecies';
import { diaCorto, diaLocal, type Informe } from '@/domain/informe';
import { ESTADOS_WEB, type FiltrosRegistros } from './filtrosRegistros';

/**
 * Informe en PDF de la pestaña Datos: las cuentas de lo que se ve con los filtros puestos (estados, técnicos, formularios, días).
 * Aquí solo hay presentación; las cuentas están en domain/informe.ts.
 */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/** Los filtros puestos, en frases cortas, para que el informe diga de qué datos sale. */
export function textoFiltros(f: FiltrosRegistros, busqueda: string, registros: ResumenRegistro[], opciones: OpcionesFiltro): string[] {
  const l: string[] = [];
  const d = diaCorto(f.desde);
  const h = diaCorto(f.hasta);
  l.push(f.desde && f.hasta ? `Fechas: del ${d} al ${h}` : f.desde ? `Fechas: desde el ${d}` : f.hasta ? `Fechas: hasta el ${h}` : 'Fechas: sin límite');
  if (f.estados.size < ESTADOS_WEB.length) l.push(`Estado: ${ESTADOS_WEB.filter((e) => f.estados.has(e.id)).map((e) => e.texto).join(', ') || 'ninguno'}`);
  if (f.tecnicos.size) {
    const nombre = new Map(registros.map((r) => [r.tecnico_email, r.tecnico_nombre || r.tecnico_email]));
    l.push(`Técnicos: ${[...f.tecnicos].map((e) => nombre.get(e) ?? e).join(', ')}`);
  }
  const o = f.observado;
  if (criteriosActivos(o) > 0) {
    if (o.especies.size) l.push(`Especies: ${[...o.especies].map((c) => opciones.especies.find((x) => x.clave === c)?.etiqueta ?? c).join(', ')}`);
    if (o.estadios.size) l.push(`Estadios: ${[...o.estadios].join(', ')}`);
    if (o.densMin !== null || o.densMax !== null) l.push(`Densidad: ${o.densMin ?? '…'} a ${o.densMax ?? '…'} ind/m²`);
  }
  if (busqueda.trim()) l.push(`Búsqueda: «${busqueda.trim()}»`);
  return l;
}

const num = (n: number): string => n.toLocaleString('es-ES');
const hoy = (): string => diaLocal(new Date().toISOString());
const rango = (inf: Informe): string => (inf.total === 0 ? '—' : inf.primero === inf.ultimo ? diaCorto(inf.primero) : `${diaCorto(inf.primero)} – ${diaCorto(inf.ultimo)}`);
const h = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (parte: number, total: number): number => (total > 0 ? (parte / total) * 100 : 0);

/** Barra apilada: validadas (verde) y completas pendientes de validar (ámbar), con el ancho relativo a `max`. */
function barraEstados(completo: number, validado: number, max: number): string {
  const ancho = pct(completo + validado, max);
  return `<div class="pista"><div class="barra" style="width:${ancho.toFixed(1)}%"><i class="val" style="flex:${validado}"></i><i class="com" style="flex:${completo}"></i></div></div>`;
}

/** Colores del informe (documento aparte de la pantalla: aquí no hay temas claro/oscuro). */
const CSS_INFORME = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  :root { --verde: #059669; --verde-osc: #047857; --verde-cl: #d1fae5; --ambar: #f59e0b; --ambar-cl: #fef3c7; --tinta: #18181b; --suave: #71717a; --linea: #e4e4e7; --fondo: #f4f4f5; }
  body { margin: 0; font: 12px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--tinta); }
  /* Los márgenes van en una tabla con cabecera y pie vacíos: se repiten en cada hoja, sea cual sea la configuración de impresión */
  table.hoja { width: 100%; border-collapse: collapse; }
  .esp { height: 15mm; }
  td.cont { padding: 0 15mm; }
  section { margin-bottom: 18px; }
  .portada { background: var(--verde); color: #fff; border-radius: 16px; padding: 22px 26px; }
  .portada small { display: block; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; opacity: .85; }
  .portada h1 { margin: 4px 0 2px; font-size: 26px; line-height: 1.15; }
  .portada p { margin: 0; opacity: .92; }
  .filtros { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .filtros span { background: var(--fondo); border: 1px solid var(--linea); border-radius: 999px; padding: 3px 11px; font-size: 11px; color: #3f3f46; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 10px; }
  .kpi { background: var(--fondo); border-radius: 12px; padding: 12px 14px; border-top: 4px solid var(--verde); }
  .kpi.am { border-top-color: var(--ambar); }
  .kpi.gr { border-top-color: #a1a1aa; }
  .kpi b { display: block; font-size: 26px; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .kpi span { color: var(--suave); font-size: 11px; }
  h2 { font-size: 14px; margin: 0 0 10px; display: flex; align-items: center; gap: 8px; break-after: avoid; }
  h2::before { content: ""; width: 4px; height: 15px; border-radius: 2px; background: var(--verde); }
  .leyenda { display: flex; gap: 14px; color: var(--suave); font-size: 11px; margin-bottom: 8px; }
  .leyenda i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 5px; vertical-align: -1px; }
  i.val { background: var(--verde); } i.com { background: var(--ambar); }
  .pista { background: var(--fondo); border-radius: 6px; height: 12px; overflow: hidden; }
  .pista.alta { height: 22px; border-radius: 8px; }
  .barra { display: flex; height: 100%; min-width: 0; }
  .barra i { display: block; height: 100%; }
  .fila { display: grid; grid-template-columns: 34% 1fr 18%; align-items: center; gap: 12px; padding: 7px 0; border-bottom: 1px solid var(--linea); break-inside: avoid; }
  .fila:last-child { border-bottom: 0; }
  .fila .nombre { font-weight: 600; overflow-wrap: anywhere; }
  .fila .nombre small { display: block; font-weight: 400; color: var(--suave); font-size: 10.5px; }
  .fila .cifras { text-align: right; font-variant-numeric: tabular-nums; }
  .fila .cifras b { font-size: 14px; }
  .fila .cifras small { display: block; color: var(--suave); font-size: 10.5px; }
  .dias { display: flex; align-items: flex-end; gap: 4px; height: 130px; padding-top: 6px; border-bottom: 1px solid var(--linea); }
  .dia { flex: 1 1 0; min-width: 0; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; }
  .dia em { font-style: normal; font-size: 9.5px; color: var(--suave); font-variant-numeric: tabular-nums; }
  .dia i { display: block; width: 100%; max-width: 34px; background: var(--verde); border-radius: 4px 4px 0 0; min-height: 2px; }
  .etq { display: flex; gap: 4px; margin-top: 4px; }
  .etq span { flex: 1 1 0; min-width: 0; text-align: center; font-size: 9px; color: var(--suave); white-space: nowrap; overflow: visible; }
  .pie { color: var(--suave); font-size: 10.5px; text-align: center; padding-top: 6px; }
`;

/** Documento del informe (HTML aparte, listo para imprimir). Visual: portada, cifras grandes, barras por técnico y formulario y gráfico por días. */
function htmlInforme(inf: Informe, filtros: string[]): string {
  const titulo = `Informe de controles ${hoy()}`;
  const kpis: Array<[number, string, string]> = [[inf.total, 'Controles', ''], [inf.validado, 'Validadas', ''], [inf.completo, 'Pendientes de validar', 'am'], [inf.fotos, 'Fotos', 'gr'], [inf.tecnicos.length, inf.tecnicos.length === 1 ? 'Técnico' : 'Técnicos', 'gr']];
  if (inf.borrador) kpis.splice(3, 0, [inf.borrador, 'Borradores', 'gr']);
  const maxTec = Math.max(1, ...inf.tecnicos.map((t) => t.total));
  const maxForm = Math.max(1, ...inf.formularios.map((f) => f.total));
  const maxDia = Math.max(1, ...inf.dias.map((d) => d.total));
  const cadaN = Math.ceil(inf.dias.length / 14); // con muchos días solo se rotulan algunos
  const conValores = inf.dias.length <= 31;
  const leyenda = '<div class="leyenda"><span><i class="val"></i>Validadas</span><span><i class="com"></i>Pendientes de validar</span></div>';

  const secciones = [
    `<section><div class="portada"><small>SPCam · Control de campo</small><h1>Informe de controles</h1><p>${h(inf.total === 0 ? 'Sin controles' : `Periodo con controles: ${rango(inf)}`)} · generado el ${h(new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }))}</p></div><div class="filtros">${filtros.map((f) => `<span>${h(f)}</span>`).join('')}</div></section>`,
    `<section><div class="kpis">${kpis.map(([v, t, c]) => `<div class="kpi ${c}"><b>${num(v)}</b><span>${h(t)}</span></div>`).join('')}</div></section>`,
    `<section><h2>Estado de los controles</h2>${leyenda}<div class="pista alta">${barraEstados(inf.completo, inf.validado, inf.total)}</div><p class="pie" style="text-align:left">${num(inf.validado)} validadas (${Math.round(pct(inf.validado, inf.total))} %) · ${num(inf.completo)} pendientes de validar (${Math.round(pct(inf.completo, inf.total))} %)</p></section>`,
    `<section><h2>Por técnico</h2>${leyenda}${inf.tecnicos
      .map(
        (t) =>
          `<div class="fila"><div class="nombre">${h(t.tecnico)}<small>${num(t.dias)} ${t.dias === 1 ? 'día' : 'días'} · último ${h(diaCorto(t.ultimo))}</small></div>${barraEstados(t.completo, t.validado, maxTec)}<div class="cifras"><b>${num(t.total)}</b><small>${num(t.validado)} validadas · ${num(t.fotos)} fotos</small></div></div>`,
      )
      .join('')}</section>`,
    `<section><h2>Por formulario</h2>${inf.formularios
      .map((f) => `<div class="fila"><div class="nombre">${h(f.formulario)}</div>${barraEstados(f.total - f.validado, f.validado, maxForm)}<div class="cifras"><b>${num(f.total)}</b><small>${num(f.validado)} validadas</small></div></div>`)
      .join('')}</section>`,
    inf.dias.length > 0
      ? `<section><h2>Controles por día</h2><div class="dias">${inf.dias
          .map((d) => `<div class="dia">${conValores ? `<em>${d.total}</em>` : ''}<i style="height:${Math.max(3, Math.round(pct(d.total, maxDia) * 0.9))}%"></i></div>`)
          .join('')}</div><div class="etq">${inf.dias.map((d, i) => `<span>${i % cadaN === 0 ? h(diaCorto(d.dia).slice(0, 5)) : ''}</span>`).join('')}</div></section>`
      : '',
    `<p class="pie">Informe generado con SPCam el ${h(new Date().toLocaleString('es-ES'))}</p>`,
  ];
  const fila = (c: string): string => `<tr><td class="cont">${c}</td></tr>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${h(titulo)}</title><style>${CSS_INFORME}</style></head><body>
    <table class="hoja"><thead><tr><td><div class="esp"></div></td></tr></thead><tbody>${secciones.map(fila).join('')}</tbody><tfoot><tr><td><div class="esp"></div></td></tr></tfoot></table>
  </body></html>`;
}

/**
 * PDF: se abre el cuadro de imprimir del navegador con el informe ya maquetado (elegir «Guardar como PDF»).
 * Se hace en un iframe oculto: no depende de ventanas emergentes y no toca la pantalla de la app.
 */
export function abrirInformePdf(inf: Informe, filtros: string[]): void {
  const marco = el('iframe');
  marco.setAttribute('aria-hidden', 'true');
  marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(marco);
  const win = marco.contentWindow!;
  win.document.open();
  win.document.write(htmlInforme(inf, filtros));
  win.document.close();
  const quitar = (): void => marco.remove();
  win.addEventListener('afterprint', quitar);
  window.setTimeout(quitar, 120000); // por si el navegador no avisa al cerrar el cuadro
  // Pequeña espera para que el iframe termine de maquetar antes de imprimir
  window.setTimeout(() => {
    win.focus();
    win.print();
  }, 250);
}

/** Solo para pruebas: el documento del informe como texto. */
export const __htmlInformeParaPruebas = htmlInforme;
