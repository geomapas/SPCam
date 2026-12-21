import type { OpcionesFiltro, ResumenRegistro } from '@/data/api/lecturaApi';
import { crearXlsx, type HojaXlsx } from '@/data/files/informeXlsx';
import { criteriosActivos } from '@/domain/formularios/filtroEspecies';
import { diaCorto, diaLocal, type Informe } from '@/domain/informe';
import { ESTADOS_WEB, type FiltrosRegistros } from './filtrosRegistros';

/**
 * Resumen de la pestaña Datos: las cuentas de lo que se ve con los filtros puestos (estados, técnicos, formularios, días),
 * y el informe descargable en Excel y PDF. Aquí solo hay presentación; las cuentas están en domain/informe.ts.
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

// ───────────────────────── Bloque «Resumen» en pantalla ─────────────────────────

function tabla(cabeceras: Array<{ t: string; num?: boolean }>, filas: string[][]): HTMLElement {
  const marco = el('div', 'datos-tabla-marco');
  const t = el('table', 'datos-tabla');
  const cab = el('tr');
  cabeceras.forEach((c) => {
    const th = el('th', c.num ? 'num' : undefined, c.t);
    th.scope = 'col';
    cab.append(th);
  });
  const cabecera = el('thead');
  cabecera.append(cab);
  t.append(cabecera);
  const cuerpo = el('tbody');
  for (const f of filas) {
    const tr = el('tr');
    f.forEach((v, i) => tr.append(el('td', cabeceras[i]?.num ? 'num' : undefined, v)));
    cuerpo.append(tr);
  }
  t.append(cuerpo);
  marco.append(t);
  return marco;
}

function chip(valor: number, rotulo: string): HTMLElement {
  const c = el('div', 'resumen-chip');
  c.append(el('span', 'resumen-chip-valor', num(valor)), el('span', 'resumen-chip-rotulo', rotulo));
  return c;
}

/** Pinta el resumen dentro de `cont` (lo vacía antes). */
export function pintarResumen(cont: HTMLElement, inf: Informe): void {
  cont.replaceChildren();
  if (inf.total === 0) {
    cont.append(el('p', 'nota', 'Sin controles con estos filtros.'));
    return;
  }
  const chips = el('div', 'resumen-chips');
  chips.append(chip(inf.total, 'Controles'), chip(inf.completo, 'Completas'), chip(inf.validado, 'Validadas'));
  if (inf.borrador > 0) chips.append(chip(inf.borrador, 'Borradores'));
  chips.append(chip(inf.fotos, 'Fotos'), chip(inf.tecnicos.length, inf.tecnicos.length === 1 ? 'Técnico' : 'Técnicos'));
  cont.append(chips, el('p', 'nota', `Periodo con controles: ${rango(inf)}`));

  const rejilla = el('div', 'resumen-rejilla');
  const bloqueTec = el('div', 'resumen-bloque');
  bloqueTec.append(
    el('h3', 'g-subtitulo', 'Por técnico'),
    tabla(
      [{ t: 'Técnico' }, { t: 'Controles', num: true }, { t: 'Completas', num: true }, { t: 'Validadas', num: true }, { t: 'Días', num: true }, { t: 'Último' }],
      inf.tecnicos.map((t) => [t.tecnico, num(t.total), num(t.completo), num(t.validado), num(t.dias), diaCorto(t.ultimo)]),
    ),
  );
  const bloqueForm = el('div', 'resumen-bloque');
  bloqueForm.append(
    el('h3', 'g-subtitulo', 'Por formulario'),
    tabla([{ t: 'Formulario' }, { t: 'Controles', num: true }, { t: 'Validadas', num: true }], inf.formularios.map((f) => [f.formulario, num(f.total), num(f.validado)])),
  );
  rejilla.append(bloqueTec, bloqueForm);
  cont.append(rejilla);

  // Controles por día: barras finas, una por día con controles
  if (inf.dias.length > 1) {
    const max = Math.max(...inf.dias.map((d) => d.total));
    const bloqueDias = el('div', 'resumen-bloque');
    const barras = el('div', 'resumen-dias');
    barras.setAttribute('role', 'img');
    barras.setAttribute('aria-label', `Controles por día, de ${diaCorto(inf.primero)} a ${diaCorto(inf.ultimo)}`);
    for (const d of inf.dias) {
      const b = el('span', 'resumen-dia');
      b.style.height = `${Math.max(4, Math.round((d.total / max) * 100))}%`;
      b.title = `${diaCorto(d.dia)}: ${d.total}`;
      barras.append(b);
    }
    const pie = el('div', 'resumen-dias-pie nota');
    pie.append(el('span', undefined, diaCorto(inf.primero)), el('span', undefined, `máx. ${num(max)} en un día`), el('span', undefined, diaCorto(inf.ultimo)));
    bloqueDias.append(el('h3', 'g-subtitulo', 'Controles por día'), barras, pie);
    cont.append(bloqueDias);
  }
}

// ───────────────────────── Descargas ─────────────────────────

function descargar(bytes: BlobPart, mime: string, nombre: string): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = el('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Excel con varias hojas: Resumen, Por técnico, Por formulario, Por día y el Listado completo de lo filtrado. */
export function descargarInformeExcel(inf: Informe, filtros: string[], listado: Array<Array<string | number | null>>): void {
  const hojas: HojaXlsx[] = [
    {
      nombre: 'Resumen',
      anchos: [24, 60],
      filas: [
        ['Informe de controles', ''],
        ['Generado', new Date().toLocaleString('es-ES')],
        ['Periodo con controles', rango(inf)],
        ...filtros.map((f, i): [string, string] => [i === 0 ? 'Filtros' : '', f]),
        ['Controles', inf.total],
        ['Completas', inf.completo],
        ['Validadas', inf.validado],
        ...(inf.borrador ? ([['Borradores', inf.borrador]] as Array<[string, number]>) : []),
        ['Fotos', inf.fotos],
        ['Técnicos', inf.tecnicos.length],
      ],
    },
    {
      nombre: 'Por técnico',
      anchos: [30, 11, 11, 11, 8, 20, 14],
      filas: [['Técnico', 'Controles', 'Completas', 'Validadas', 'Fotos', 'Días con controles', 'Último día'], ...inf.tecnicos.map((t) => [t.tecnico, t.total, t.completo, t.validado, t.fotos, t.dias, diaCorto(t.ultimo)])],
    },
    { nombre: 'Por formulario', anchos: [34, 11, 11], filas: [['Formulario', 'Controles', 'Validadas'], ...inf.formularios.map((f) => [f.formulario, f.total, f.validado])] },
    { nombre: 'Por día', anchos: [14, 11], filas: [['Día', 'Controles'], ...inf.dias.map((d) => [diaCorto(d.dia), d.total])] },
    { nombre: 'Listado', anchos: [26, 20, 26, 12, 22, 30, 28, 9, 11, 11, 7, 20, 38], filas: listado },
  ];
  descargar(crearXlsx(hojas) as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `informe controles ${hoy()}.xlsx`);
}

const h = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function tablaHtml(cab: Array<{ t: string; num?: boolean }>, filas: string[][]): string {
  return `<table><thead><tr>${cab.map((c) => `<th${c.num ? ' class="n"' : ''}>${h(c.t)}</th>`).join('')}</tr></thead><tbody>${filas
    .map((f) => `<tr>${f.map((v, i) => `<td${cab[i]?.num ? ' class="n"' : ''}>${h(v)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

/**
 * PDF: se abre el cuadro de imprimir del navegador con el informe ya maquetado (elegir «Guardar como PDF»).
 * Se hace en un iframe oculto: no depende de ventanas emergentes y no toca la pantalla de la app.
 */
export function abrirInformePdf(inf: Informe, filtros: string[]): void {
  const titulo = `Informe de controles ${hoy()}`;
  const estados = [['Controles', inf.total], ['Completas', inf.completo], ['Validadas', inf.validado], ...(inf.borrador ? [['Borradores', inf.borrador]] : []), ['Fotos', inf.fotos], ['Técnicos', inf.tecnicos.length]] as Array<[string, number]>;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${h(titulo)}</title><style>
    @page { size: A4; margin: 16mm 14mm; }
    * { box-sizing: border-box; }
    body { font: 12px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1c2b24; margin: 0; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    h2 { font-size: 13px; margin: 20px 0 6px; break-after: avoid; }
    p { margin: 0; color: #5b6b63; }
    ul { margin: 6px 0 0; padding-left: 18px; color: #3d4d45; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
    .chip { border: 1px solid #d5ded9; border-radius: 10px; padding: 8px 14px; min-width: 96px; }
    .chip b { display: block; font-size: 20px; font-variant-numeric: tabular-nums; }
    .chip span { color: #5b6b63; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid #e3e9e5; }
    th { font-size: 10.5px; color: #5b6b63; border-bottom: 1px solid #b8c5be; }
    .n { text-align: right; font-variant-numeric: tabular-nums; }
    tr { break-inside: avoid; }
  </style></head><body>
    <h1>${h(titulo)}</h1>
    <p>Generado el ${h(new Date().toLocaleString('es-ES'))} · Periodo con controles: ${h(rango(inf))}</p>
    <ul>${filtros.map((f) => `<li>${h(f)}</li>`).join('')}</ul>
    <div class="chips">${estados.map(([t, v]) => `<div class="chip"><b>${num(v)}</b><span>${h(t)}</span></div>`).join('')}</div>
    <h2>Por técnico</h2>
    ${tablaHtml(
      [{ t: 'Técnico' }, { t: 'Controles', num: true }, { t: 'Completas', num: true }, { t: 'Validadas', num: true }, { t: 'Fotos', num: true }, { t: 'Días', num: true }, { t: 'Último día' }],
      inf.tecnicos.map((t) => [t.tecnico, num(t.total), num(t.completo), num(t.validado), num(t.fotos), num(t.dias), diaCorto(t.ultimo)]),
    )}
    <h2>Por formulario</h2>
    ${tablaHtml([{ t: 'Formulario' }, { t: 'Controles', num: true }, { t: 'Validadas', num: true }], inf.formularios.map((f) => [f.formulario, num(f.total), num(f.validado)]))}
    <h2>Controles por día</h2>
    ${tablaHtml([{ t: 'Día' }, { t: 'Controles', num: true }], inf.dias.map((d) => [diaCorto(d.dia), num(d.total)]))}
  </body></html>`;

  const marco = el('iframe');
  marco.setAttribute('aria-hidden', 'true');
  marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(marco);
  const win = marco.contentWindow!;
  win.document.open();
  win.document.write(html);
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
