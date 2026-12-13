import { borrarRegistroNube, cambiarEstadoRegistros, detalleRegistro, lecturaDisponible, listarRegistros, type ResumenRegistro } from '@/data/api/lecturaApi';
import { describirRespuestas, especiesObservadas, etiquetaRegistro, type FilaEspecie } from '@/domain/formularios/detalle';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoBaseDatos, iconoCheck, iconoFlechaDer, iconoLapiz, iconoDescargar, iconoMira, iconoPapelera, iconoSync } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';
import { controlesObservado, copiarFiltros, crearFiltros, cumpleFiltros, ESTADOS_WEB, type FiltrosRegistros } from './filtrosRegistros';
import { estadoVacio } from './vacio';
import type { OpcionesFiltro } from '@/data/api/lecturaApi';

type Estado = ResumenRegistro['estado'];
type Columna = 'punto' | 'fecha' | 'tecnico' | 'estado' | 'observado' | 'fotos' | 'enviada';

const ESTADOS: { id: Estado; texto: string; clase: string }[] = [
  { id: 'BORRADOR', texto: 'Borrador', clase: 'borrador' },
  { id: 'COMPLETO', texto: 'Completa', clase: 'completo' },
  { id: 'VALIDADO', texto: 'Validada', clase: 'enviada' },
];
const TEXTO_ESTADO = Object.fromEntries(ESTADOS.map((e) => [e.id, e])) as Record<Estado, (typeof ESTADOS)[number]>;

const COLUMNAS: { id: Columna; texto: string; numerica?: boolean }[] = [
  { id: 'punto', texto: 'Punto' },
  { id: 'fecha', texto: 'Fecha' },
  { id: 'tecnico', texto: 'Técnico' },
  { id: 'estado', texto: 'Estado' },
  { id: 'observado', texto: 'Observado' },
  { id: 'fotos', texto: 'Fotos', numerica: true },
  { id: 'enviada', texto: 'Enviada' },
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const fechaCorta = (iso: string | null): string => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—');

/** Nombre de cada grupo observado (los códigos llegan de la API). */
const GRUPOS: Record<string, string> = {
  SALTAMONTES: 'Saltamontes', ENSIFEROS: 'Ensíferos', MANTODEOS: 'Mantodeos', ARACNIDOS: 'Arácnidos',
  COLEOPTEROS: 'Coleópteros', AVES: 'Aves', REPTILES: 'Reptiles', ANFIBIOS: 'Anfibios',
};
const nombreGrupo = (c: string): string => GRUPOS[c] ?? c.charAt(0) + c.slice(1).toLowerCase();

/** Valor de ordenación de una columna. */
function clave(r: ResumenRegistro, c: Columna): string | number {
  switch (c) {
    case 'punto': return etiquetaRegistro(r).toLowerCase();
    case 'fecha': return r.fecha_hora;
    case 'tecnico': return r.tecnico_email.toLowerCase();
    case 'estado': return ESTADOS.findIndex((e) => e.id === r.estado);
    case 'observado': return r.grupos.length;
    case 'fotos': return r.fotos;
    case 'enviada': return r.enviado_en ?? '';
  }
}

/** Una celda de CSV: entre comillas si lleva separador, comillas o saltos de línea. */
const celdaCsv = (v: string | number | null): string => {
  const t = v === null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : v;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** Fecha en hora local, como la reconoce Excel en español (dd/mm/aaaa hh:mm:ss). */
const fechaExcel = (iso: string): string => new Date(iso).toLocaleString('es-ES');

/** CSV para Excel en español: separador «;», decimales con coma y BOM para que reconozca las tildes. */
export function aCsv(lista: ResumenRegistro[]): string {
  const cab = ['Punto', 'Fecha y hora', 'Técnico', 'Estado', 'Grupos observados', 'Formulario', 'Versión', 'Latitud', 'Longitud', 'Fotos', 'Enviada', 'Id'];
  const filas = lista.map((r) => [
    etiquetaRegistro(r), fechaExcel(r.fecha_hora), r.tecnico_email, TEXTO_ESTADO[r.estado].texto, r.grupos.map(nombreGrupo).join(', '), r.id_formulario, r.version,
    r.lat, r.lon, r.fotos, r.enviado_en ? fechaExcel(r.enviado_en) : '', r.id,
  ]);
  return '﻿' + [cab, ...filas].map((f) => f.map(celdaCsv).join(';')).join('\r\n');
}

/**
 * Pestaña «Datos»: los controles de la nube en forma de tabla, con filtros, orden, exportación a CSV, apertura en el mapa
 * y las acciones del gestor (validar, reabrir, borrar; validar todos los filtrados). Carga al abrir la pestaña.
 * Se comunica con el mapa por eventos: «spcam:abrir-registro» (id) y «spcam:registros-cambiados».
 */
export function montarVistaDatos(): HTMLElement {
  const vista = document.createElement('main');
  vista.className = 'g-vista';
  vista.hidden = true;
  vista.innerHTML = `
    <div class="g-pagina datos-pagina">
      <div class="g-pagina-cab">
        <div>
          <h1 class="g-titulo">Datos</h1>
          <p class="nota">Consulta, filtra y ordena los controles; valida o exporta lo que ves.</p>
        </div>
      </div>
      <div class="g-tarjeta datos-tarjeta"></div>
    </div>`;
  const tarjeta = vista.querySelector<HTMLElement>('.datos-tarjeta')!;
  document.body.append(vista);

  let registros: ResumenRegistro[] = [];
  let cargando = false;
  let cargado = false;
  let error: string | null = null;
  let texto = '';
  let filtros: FiltrosRegistros = crearFiltros();
  let opciones: OpcionesFiltro = { especies: [], estadios: [] };
  const controles = { especiesAbierto: false };
  let orden: { col: Columna; asc: boolean } = { col: 'fecha', asc: false };
  /** Filas desplegadas y las especies ya pedidas de cada una (null = no se pudo cargar). */
  const abiertas = new Set<string>();
  const especies = new Map<string, FilaEspecie[] | null>();

  const visibles = (): ResumenRegistro[] => {
    const t = texto.trim().toLowerCase();
    const lista = registros.filter((r) => cumpleFiltros(r, filtros) && (!t || `${etiquetaRegistro(r)} ${r.tecnico_email} ${r.nombre_punto ?? ''}`.toLowerCase().includes(t)));
    const dir = orden.asc ? 1 : -1;
    return lista.sort((a, b) => {
      const x = clave(a, orden.col);
      const y = clave(b, orden.col);
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  };

  async function cargar(manual = false): Promise<void> {
    if (cargando || !lecturaDisponible) return;
    cargando = true;
    error = null;
    pintar();
    try {
      const r = await listarRegistros();
      registros = r.registros;
      opciones = r.opciones;
      especies.clear(); // lo cargado puede haber cambiado
      cargado = true;
      if (manual) mostrarAviso(`${registros.length} registros cargados.`);
    } catch (e) {
      error = e instanceof Error ? e.message : 'No se pudieron cargar los registros.';
    } finally {
      cargando = false;
      pintar();
    }
  }
  /** Avisa al mapa de que hay cambios y recarga la tabla. */
  async function cambiado(): Promise<void> {
    window.dispatchEvent(new CustomEvent('spcam:registros-cambiados'));
    await cargar();
  }

  function confirmar(titulo: string, texto: string, boton: string, clase: 'acento' | 'coral', hacer: () => Promise<void>): void {
    abrirModal({
      etiqueta: 'Datos',
      titulo,
      contenido: el('p', 'nota', texto),
      botones: [
        { texto: 'Cancelar' },
        {
          texto: boton,
          clase,
          alPulsar: async (cerrar) => {
            try {
              await hacer();
              cerrar();
            } catch (e) {
              mostrarAviso(e instanceof Error ? e.message : 'No se pudo hacer.', 'error');
            }
          },
        },
      ],
    });
  }

  function validarLista(lista: ResumenRegistro[]): void {
    const completas = lista.filter((r) => r.estado === 'COMPLETO');
    if (completas.length === 0) {
      mostrarAviso('No hay fichas completas por validar en lo que ves.');
      return;
    }
    const omitidas = lista.length - completas.length;
    confirmar(
      completas.length === 1 ? '¿Validar 1 ficha?' : `¿Validar ${completas.length} fichas?`,
      `Se marcarán como validadas las fichas completas que ves en la tabla${omitidas ? ` (las otras ${omitidas}, ya validadas o en borrador, no cambian)` : ''}. Podrás reabrirlas después.`,
      'Validar',
      'acento',
      async () => {
        const n = await cambiarEstadoRegistros(completas.map((r) => r.id), 'VALIDADO');
        mostrarAviso(n === 1 ? '1 ficha validada.' : `${n} fichas validadas.`);
        await cambiado();
      },
    );
  }

  function exportar(lista: ResumenRegistro[]): void {
    const url = URL.createObjectURL(new Blob([aCsv(lista)], { type: 'text/csv;charset=utf-8' }));
    const a = el('a');
    a.href = url;
    const d = new Date();
    a.download = `controles ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function botonIcono(titulo: string, icono: string, alPulsar: () => void, clase = ''): HTMLButtonElement {
    const b = el('button', `btn-icono ${clase}`.trim());
    b.type = 'button';
    b.title = titulo;
    b.setAttribute('aria-label', titulo);
    b.innerHTML = icono;
    b.addEventListener('click', alPulsar);
    return b;
  }

  /** Despliega o pliega las especies de un registro; si no están, se piden (una sola vez) al abrir. */
  async function alternar(id: string): Promise<void> {
    if (abiertas.has(id)) {
      abiertas.delete(id);
      pintar();
      return;
    }
    abiertas.add(id);
    pintar();
    if (especies.has(id)) return;
    try {
      const d = await detalleRegistro(id);
      especies.set(id, d.definicion ? especiesObservadas(describirRespuestas(d.definicion, d.respuestas)) : null);
    } catch {
      especies.set(id, null);
    }
    pintar();
  }

  /** La minitabla de especies de un registro desplegado. */
  function minitabla(id: string): HTMLElement {
    const caja = el('div', 'datos-mini');
    if (!especies.has(id)) {
      caja.append(el('p', 'nota', 'Cargando las especies…'));
      return caja;
    }
    const filas = especies.get(id);
    if (filas === null || filas === undefined) {
      caja.append(el('p', 'nota', 'No se pudieron cargar las especies de este control.'));
      return caja;
    }
    if (filas.length === 0) {
      caja.append(el('p', 'nota', 'Sin especies registradas.'));
      return caja;
    }
    const t = el('table', 'datos-tabla datos-mini-tabla');
    const cab = el('tr');
    for (const [i, h] of ['Grupo', 'Especie', 'Estadio', 'Individuos (20 m²)', 'Densidad'].entries()) {
      const th = el('th', i >= 3 ? 'num' : undefined, h);
      th.scope = 'col';
      cab.append(th);
    }
    const cabeza = el('thead');
    cabeza.append(cab);
    t.append(cabeza);
    const cuerpo = el('tbody');
    for (const f of filas) {
      const tr = el('tr');
      [f.grupo, f.especie, f.estadio, f.individuos, f.densidad].forEach((v, i) => tr.append(el('td', i >= 3 ? 'num' : undefined, v)));
      cuerpo.append(tr);
    }
    t.append(cuerpo);
    caja.append(t);
    return caja;
  }

  function pintar(): void {
    tarjeta.replaceChildren();
    if (!lecturaDisponible) {
      tarjeta.append(estadoVacio({ icono: iconoBaseDatos(28), titulo: 'Sin conexión con la nube', texto: 'Esta versión no tiene configurado el inicio de sesión.' }));
      return;
    }
    if (error) {
      tarjeta.append(el('p', 'nota', error));
      const otra = el('button', 'btn btn-suave btn-mini', 'Reintentar');
      otra.type = 'button';
      otra.addEventListener('click', () => void cargar(true));
      tarjeta.append(otra);
      return;
    }
    if (!cargado) {
      tarjeta.append(el('p', 'nota', 'Cargando los registros…'));
      return;
    }
    if (registros.length === 0) {
      tarjeta.append(estadoVacio({ icono: iconoBaseDatos(28), titulo: 'Sin registros', texto: 'Cuando los técnicos envíen fichas, aparecerán aquí.' }));
      return;
    }

    // ── Filtros ──
    const barra = el('div', 'datos-barra');
    const buscar = el('input', 'campo-texto datos-buscar');
    buscar.type = 'search';
    buscar.placeholder = 'Buscar por punto o técnico';
    buscar.setAttribute('aria-label', 'Buscar');
    buscar.value = texto;
    buscar.addEventListener('input', () => {
      texto = buscar.value;
      pintarTabla();
    });
    const estados = el('div', 'det-chips');
    for (const e of ESTADOS_WEB) {
      const b = el('button', 'opcion-cap mini', e.texto);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(filtros.estados.has(e.id)));
      b.addEventListener('click', () => {
        if (filtros.estados.has(e.id)) filtros.estados.delete(e.id);
        else filtros.estados.add(e.id);
        b.setAttribute('aria-pressed', String(filtros.estados.has(e.id)));
        pintarTabla();
      });
      estados.append(b);
    }
    const selTecnico = el('select', 'campo-texto');
    selTecnico.setAttribute('aria-label', 'Técnico');
    selTecnico.append(new Option('Todos los técnicos', ''));
    for (const t of [...new Set(registros.map((r) => r.tecnico_email))].sort()) selTecnico.append(new Option(t, t));
    selTecnico.value = filtros.tecnico;
    selTecnico.addEventListener('change', () => {
      filtros.tecnico = selTecnico.value;
      pintarTabla();
    });
    const fecha = (valor: string, etiqueta: string, alCambiar: (v: string) => void): HTMLInputElement => {
      const i = el('input', 'campo-texto');
      i.type = 'date';
      i.value = valor;
      i.title = etiqueta;
      i.setAttribute('aria-label', etiqueta);
      i.addEventListener('change', () => alCambiar(i.value));
      return i;
    };
    barra.append(
      buscar, estados, selTecnico,
      fecha(filtros.desde, 'Desde', (v) => ((filtros.desde = v), pintarTabla())),
      fecha(filtros.hasta, 'Hasta', (v) => ((filtros.hasta = v), pintarTabla())),
    );
    tarjeta.append(barra);
    const observado = controlesObservado({ filtros, registros, opciones, estado: controles, alCambiar: pintar });
    if (observado.length) {
      const caja = el('div', 'datos-filtro-observado');
      caja.append(...observado);
      tarjeta.append(caja);
    }

    // ── Acciones sobre lo filtrado ──
    const acciones = el('div', 'datos-acciones');
    const contador = el('span', 'nota datos-contador');
    const act = el('button', 'btn btn-suave btn-mini');
    act.type = 'button';
    act.disabled = cargando;
    act.insertAdjacentHTML('beforeend', iconoSync(14));
    act.append(el('span', undefined, 'Actualizar'));
    act.addEventListener('click', () => void cargar(true));
    const validar = el('button', 'btn btn-acento btn-mini');
    validar.type = 'button';
    validar.insertAdjacentHTML('beforeend', iconoCheck(14));
    const textoValidar = el('span');
    validar.append(textoValidar);
    validar.addEventListener('click', () => validarLista(visibles()));
    const exp = el('button', 'btn btn-suave btn-mini');
    exp.type = 'button';
    exp.insertAdjacentHTML('beforeend', iconoDescargar(14));
    exp.append(el('span', undefined, 'Exportar CSV'));
    exp.addEventListener('click', () => {
      const l = visibles();
      if (l.length === 0) mostrarAviso('No hay nada que exportar con estos filtros.');
      else exportar(l);
    });
    acciones.append(contador, act, validar, exp);
    tarjeta.append(acciones);

    const envoltorio = el('div', 'datos-tabla-marco');
    tarjeta.append(envoltorio);

    function pintarTabla(): void {
      const l = visibles();
      const porValidar = l.filter((r) => r.estado === 'COMPLETO').length;
      contador.textContent = `${l.length} de ${registros.length} controles`;
      textoValidar.textContent = `Validar los ${porValidar} filtrados`;
      validar.disabled = porValidar === 0;
      envoltorio.replaceChildren();
      if (l.length === 0) {
        envoltorio.append(el('p', 'nota', 'Ningún control cumple estos filtros.'));
        return;
      }
      const tabla = el('table', 'datos-tabla');
      const cab = el('tr');
      for (const c of COLUMNAS) {
        const th = el('th');
        th.scope = 'col';
        if (c.numerica) th.className = 'num';
        const b = el('button', 'datos-orden');
        b.type = 'button';
        b.textContent = c.texto + (orden.col === c.id ? (orden.asc ? ' ▲' : ' ▼') : '');
        th.setAttribute('aria-sort', orden.col === c.id ? (orden.asc ? 'ascending' : 'descending') : 'none');
        b.addEventListener('click', () => {
          orden = { col: c.id, asc: orden.col === c.id ? !orden.asc : c.id === 'punto' || c.id === 'tecnico' };
          pintarTabla();
        });
        th.append(b);
        cab.append(th);
      }
      cab.append(el('th', undefined, ''));
      const cabeza = el('thead');
      cabeza.append(cab);
      tabla.append(cabeza);
      const cuerpo = el('tbody');
      for (const r of l) {
        const tr = el('tr');
        const e = TEXTO_ESTADO[r.estado];
        const chip = el('span', `chip-estado ${e.clase}`, e.texto);
        const observado = el('div', 'datos-observado');
        if (r.grupos.length > 0) {
          const abierta = abiertas.has(r.id);
          const flecha = el('button', 'btn-icono datos-flecha');
          flecha.type = 'button';
          flecha.title = abierta ? 'Ocultar las especies' : 'Ver las especies';
          flecha.setAttribute('aria-label', flecha.title);
          flecha.setAttribute('aria-expanded', String(abierta));
          flecha.innerHTML = iconoFlechaDer(14);
          flecha.addEventListener('click', () => void alternar(r.id));
          observado.append(flecha, el('span', undefined, r.grupos.map(nombreGrupo).join(' · ')));
        } else {
          observado.append(el('span', 'nota', '—'));
        }
        const celdas: (string | HTMLElement)[] = [
          etiquetaRegistro(r), fechaCorta(r.fecha_hora), r.tecnico_email, chip, observado,
          String(r.fotos), fechaCorta(r.enviado_en),
        ];
        celdas.forEach((v, i) => {
          const td = el('td');
          if (COLUMNAS[i]!.numerica) td.className = 'num';
          td.append(v);
          tr.append(td);
        });
        const ac = el('td', 'datos-fila-acciones');
        const nombre = etiquetaRegistro(r);
        ac.append(
          botonIcono('Abrir en el mapa', iconoMira(16), () => window.dispatchEvent(new CustomEvent('spcam:abrir-registro', { detail: r.id }))),
          botonIcono('Editar', iconoLapiz(16), () => window.dispatchEvent(new CustomEvent('spcam:editar-registro', { detail: r.id }))),
          r.estado === 'COMPLETO'
            ? botonIcono('Validar', iconoCheck(16), () => validarLista([r]))
            : r.estado === 'VALIDADO'
              ? botonIcono('Reabrir (volver a Completa)', iconoSync(16), () =>
                  confirmar('¿Reabrir esta ficha?', `${nombre} volverá a estado Completa.`, 'Reabrir', 'acento', async () => {
                    await cambiarEstadoRegistros([r.id], 'COMPLETO');
                    mostrarAviso('Ficha reabierta.');
                    await cambiado();
                  }))
              : el('span'),
          botonIcono('Borrar', iconoPapelera(16), () =>
            confirmar('¿Borrar este control?', `${nombre} dejará de verse en la web y en el mapa. No se puede deshacer desde aquí.`, 'Borrar', 'coral', async () => {
              await borrarRegistroNube(r.id);
              mostrarAviso('Control borrado.');
              await cambiado();
            }), 'peligro'),
        );
        tr.append(ac);
        cuerpo.append(tr);
        if (abiertas.has(r.id)) {
          const det = el('tr', 'datos-detalle');
          const td = el('td');
          td.colSpan = COLUMNAS.length + 1;
          td.append(minitabla(r.id));
          det.append(td);
          cuerpo.append(det);
        }
      }
      tabla.append(cuerpo);
      envoltorio.append(tabla);
    }
    pintarTabla();
  }

  // Carga al abrir la pestaña (y cuando el mapa avisa de cambios)
  // Desde el mapa: «Ver estos N en la pestaña Datos» trae los mismos filtros
  window.addEventListener('spcam:ver-en-datos', (ev) => {
    filtros = copiarFiltros((ev as CustomEvent<FiltrosRegistros>).detail);
    texto = '';
    if (cargado) pintar();
  });
  window.addEventListener('spcam:pestana', (ev) => {
    if ((ev as CustomEvent<string>).detail === 'datos') void cargar();
  });
  window.addEventListener('spcam:registros-cambiados', () => {
    if (!vista.hidden) void cargar();
  });
  pintar();
  return vista;
}
