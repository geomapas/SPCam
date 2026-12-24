import { puede } from '@/domain/permisos';
import { borrarRegistroNube, cambiarEstadoRegistros, detalleRegistro, lecturaDisponible, listarRegistros, type ResumenRegistro } from '@/data/api/lecturaApi';
import { describirRespuestas, especiesObservadas, etiquetaRegistro, type FilaEspecie } from '@/domain/formularios/detalle';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoBaseDatos, iconoCheck, iconoFlechaDer, iconoLapiz, iconoDescargar, iconoMira, iconoPapelera, iconoSync } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';
import { exportarCapa } from '@/data/files/exportarCapa';
import type { FeatureCollection } from 'geojson';
import { controlesDisponibles, deshacerControlNube, listarControles } from '@/data/api/controlesApi';
import type { ControlNube } from '@/domain/controles/tipos';
import { cargadoBasta, copiarFiltros, crearBarraFiltros, crearFiltros, cumpleFiltros, type FiltrosRegistros } from './filtrosRegistros';
import { desdeVentana, EVENTO_VENTANA } from '@/domain/ventanaControles';
import { densidad, numero, resumenEnUnaLinea, tablaEspecies } from './resumenControl';
import { estadoVacio } from './vacio';
import type { OpcionesFiltro } from '@/data/api/lecturaApi';
import { calcularInforme } from '@/domain/informe';
import { abrirInformePdf, textoFiltros } from './informeDatos';

type Estado = ResumenRegistro['estado'];
type Columna = 'punto' | 'fecha' | 'tecnico' | 'estado' | 'control' | 'observado' | 'fotos' | 'enviada';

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
  { id: 'control', texto: 'Área' },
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
function clave(r: ResumenRegistro, c: Columna, nombreControl: (id: string) => string): string | number {
  switch (c) {
    case 'punto': return etiquetaRegistro(r).toLowerCase();
    case 'fecha': return r.fecha_hora;
    case 'tecnico': return r.tecnico_nombre.toLowerCase();
    case 'estado': return ESTADOS.findIndex((e) => e.id === r.estado);
    case 'control': return nombreControl(r.id).toLowerCase();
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
export function aCsv(lista: ResumenRegistro[], nombreControl: (id: string) => string = () => ''): string {
  return '﻿' + aFilasListado(lista, nombreControl).map((f) => f.map(celdaCsv).join(';')).join('\r\n');
}

/** Cabecera + una fila por control: las columnas del CSV. */
export function aFilasListado(lista: ResumenRegistro[], nombreControl: (id: string) => string = () => ''): Array<Array<string | number | null>> {
  const cab = ['Punto', 'Fecha y hora', 'Técnico', 'Estado', 'Control', 'Grupos observados', 'Formulario', 'Versión', 'Latitud', 'Longitud', 'Fotos', 'Enviada', 'Id'];
  const filas = lista.map((r) => [
    etiquetaRegistro(r), fechaExcel(r.fecha_hora), r.tecnico_nombre, TEXTO_ESTADO[r.estado].texto, nombreControl(r.id), r.grupos.map(nombreGrupo).join(', '), r.id_formulario, r.version,
    r.lat, r.lon, r.fotos, r.enviado_en ? fechaExcel(r.enviado_en) : '', r.id,
  ]);
  return [cab, ...filas];
}

/** Los mismos datos que el CSV, como puntos (lon, lat) para el shapefile. Los campos tienen ≤ 10 letras (límite del DBF). Sin coordenadas no hay punto. */
export function aPuntosShp(lista: ResumenRegistro[], nombreControl: (id: string) => string = () => ''): { fc: FeatureCollection; sinCoordenadas: number } {
  const features: FeatureCollection['features'] = [];
  let sin = 0;
  for (const r of lista) {
    if (r.lat === null || r.lon === null) {
      sin++;
      continue;
    }
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
      properties: {
        PUNTO: etiquetaRegistro(r),
        FECHA_HORA: fechaExcel(r.fecha_hora),
        TECNICO: r.tecnico_nombre,
        ESTADO: TEXTO_ESTADO[r.estado].texto,
        CONTROL: nombreControl(r.id),
        GRUPOS: r.grupos.map(nombreGrupo).join(', '),
        FORMULARIO: r.id_formulario,
        VERSION: r.version,
        LATITUD: r.lat,
        LONGITUD: r.lon,
        FOTOS: r.fotos,
        ENVIADA: r.enviado_en ? fechaExcel(r.enviado_en) : '',
        ID: r.id,
      },
    });
  }
  return { fc: { type: 'FeatureCollection', features }, sinCoordenadas: sin };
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
  /** Polígonos de control vigentes y, por registro, el control al que pertenece. */
  let controles: ControlNube[] = [];
  let controlDe = new Map<string, ControlNube>();
  const abiertosControl = new Set<string>();
  const nombreControl = (id: string): string => (controlDe.get(id) ? controlDe.get(id)!.nombre ?? 'Área' : '');
  let cargando = false;
  let cargado = false;
  let error: string | null = null;
  let texto = '';
  let filtros: FiltrosRegistros = crearFiltros();
  /** Desde qué día se descargó la tabla ('' = todo); null = aún nada. La web solo baja la ventana de fechas que se le pide. */
  let cargadoDesde: string | null = null;
  let opciones: OpcionesFiltro = { especies: [], estadios: [] };
  let orden: { col: Columna; asc: boolean } = { col: 'fecha', asc: false };
  /** Filas desplegadas y las especies ya pedidas de cada una (null = no se pudo cargar). */
  const abiertas = new Set<string>();
  const especies = new Map<string, FilaEspecie[] | null>();

  const visibles = (): ResumenRegistro[] => {
    const t = texto.trim().toLowerCase();
    const lista = registros.filter((r) => cumpleFiltros(r, filtros) && (!t || `${etiquetaRegistro(r)} ${r.tecnico_nombre} ${r.nombre_punto ?? ''}`.toLowerCase().includes(t)));
    const dir = orden.asc ? 1 : -1;
    return lista.sort((a, b) => {
      const x = clave(a, orden.col, nombreControl);
      const y = clave(b, orden.col, nombreControl);
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  };

  async function cargar(manual = false): Promise<void> {
    if (cargando || !lecturaDisponible) return;
    cargando = true;
    error = null;
    pintar();
    try {
      const pedido = filtros.desde;
      const r = await listarRegistros(pedido);
      cargadoDesde = pedido;
      registros = r.registros;
      opciones = r.opciones;
      especies.clear(); // lo cargado puede haber cambiado
      try {
        controles = controlesDisponibles ? await listarControles() : [];
      } catch {
        controles = []; // sin permiso o sin conexión con los controles: la tabla de registros sigue funcionando
      }
      controlDe = new Map(controles.flatMap((c) => c.registros.map((id) => [id, c] as const)));
      cargado = true;
      if (manual) mostrarAviso(`${registros.length} registros cargados.`);
    } catch (e) {
      error = e instanceof Error ? e.message : 'No se pudieron cargar los registros.';
    } finally {
      cargando = false;
      pintar();
    }
    // Si mientras se descargaba se amplió la fecha, se completa con otra descarga
    if (!error && cargadoDesde !== null && !cargadoBasta(cargadoDesde, filtros)) void cargar();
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
    const url = URL.createObjectURL(new Blob([aCsv(lista, nombreControl)], { type: 'text/csv;charset=utf-8' }));
    const a = el('a');
    a.href = url;
    const d = new Date();
    a.download = `controles ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function exportarShp(lista: ResumenRegistro[]): void {
    const { fc, sinCoordenadas } = aPuntosShp(lista, nombreControl);
    if (fc.features.length === 0) return mostrarAviso('Ninguno de estos controles tiene coordenadas.');
    const d = new Date();
    const a = exportarCapa('shp', `controles ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, fc);
    const url = URL.createObjectURL(new Blob([a.bytes as BlobPart], { type: a.mime }));
    const enlace = el('a');
    enlace.href = url;
    enlace.download = a.nombre;
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    if (sinCoordenadas > 0) mostrarAviso(`${sinCoordenadas} control${sinCoordenadas === 1 ? '' : 'es'} sin coordenadas no se ha${sinCoordenadas === 1 ? '' : 'n'} incluido.`);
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
    const barra = crearBarraFiltros({
      filtros,
      registros,
      opciones,
      // Si se amplía la fecha hacia atrás de lo descargado, hay que volver a pedir a la nube
      alCambiar: () => (cargadoDesde !== null && !cargadoBasta(cargadoDesde, filtros) ? void cargar() : pintarTabla()),
      buscador: { valor: texto, alCambiar: (v) => ((texto = v), pintarTabla()) },
    });
    tarjeta.append(barra.elemento);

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
    const expShp = el('button', 'btn btn-suave btn-mini');
    expShp.type = 'button';
    expShp.insertAdjacentHTML('beforeend', iconoDescargar(14));
    expShp.append(el('span', undefined, 'Exportar SHP'));
    expShp.addEventListener('click', () => {
      const l = visibles();
      if (l.length === 0) mostrarAviso('No hay nada que exportar con estos filtros.');
      else exportarShp(l);
    });
    // Informe en PDF de lo filtrado
    const botonPdf = el('button', 'btn btn-suave btn-mini');
    botonPdf.type = 'button';
    botonPdf.insertAdjacentHTML('beforeend', iconoDescargar(14));
    botonPdf.append(el('span', undefined, 'Informe PDF'));
    botonPdf.addEventListener('click', () => {
      const l = visibles();
      if (l.length === 0) return mostrarAviso('No hay nada que incluir en el informe con estos filtros.');
      abrirInformePdf(calcularInforme(l), textoFiltros(filtros, texto, registros, opciones));
    });
    acciones.append(contador, act);
    if (puede('validar_fichas')) acciones.append(validar);
    if (puede('exportar_datos_csv')) acciones.append(exp);
    if (puede('exportar_datos_shp')) acciones.append(expShp);
    if (puede('descargar_informes')) acciones.append(botonPdf);
    tarjeta.append(acciones);

    const envoltorio = el('div', 'datos-tabla-marco');
    tarjeta.append(envoltorio);
    const contAreas = el('div');
    tarjeta.append(contAreas);

    function pintarTabla(): void {
      const l = visibles();
      const verPuntos = filtros.tipo !== 'AREAS';
      const verAreas = filtros.tipo !== 'PUNTOS';
      for (const b of [validar, exp, expShp, botonPdf]) b.hidden = !verPuntos;
      envoltorio.hidden = !verPuntos;
      const areas = areasVisibles(l);
      contAreas.replaceChildren();
      if (verAreas && controles.length > 0) contAreas.append(seccionControles(areas));
      if (!verPuntos) {
        contador.textContent = `${areas.length} de ${controles.length} áreas`;
        return;
      }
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
          etiquetaRegistro(r), fechaCorta(r.fecha_hora), r.tecnico_nombre, chip, nombreControl(r.id) || '—', observado,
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
          puede('editar_fichas_ajenas') ? botonIcono('Editar', iconoLapiz(16), () => window.dispatchEvent(new CustomEvent('spcam:editar-registro', { detail: r.id }))) : el('span'),
          r.estado === 'COMPLETO'
            ? puede('validar_fichas')
              ? botonIcono('Validar', iconoCheck(16), () => validarLista([r]))
              : el('span')
            : r.estado === 'VALIDADO' && puede('reabrir_fichas')
              ? botonIcono('Reabrir (volver a Completa)', iconoSync(16), () =>
                  confirmar('¿Reabrir esta ficha?', `${nombre} volverá a estado Completa.`, 'Reabrir', 'acento', async () => {
                    await cambiarEstadoRegistros([r.id], 'COMPLETO');
                    mostrarAviso('Ficha reabierta.');
                    await cambiado();
                  }))
              : el('span'),
          !puede('eliminar_fichas')
            ? el('span')
            : botonIcono('Borrar', iconoPapelera(16), () =>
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

  // ── Polígonos de control ──
  const etiquetaEspecie = (codigo: string): string => opciones.especies.find((e) => e.clave === `especie:${codigo}`)?.etiqueta ?? codigo;

  /** Áreas que se ven: las que tienen algún punto que pasa los filtros (o cuyo nombre o creador coincide con la búsqueda). */
  function areasVisibles(puntosVisibles: ResumenRegistro[]): ControlNube[] {
    const ids = new Set(puntosVisibles.map((r) => r.id));
    const t = texto.trim().toLowerCase();
    return controles.filter((c) => c.registros.some((id) => ids.has(id)) || (t !== '' && `${c.nombre ?? ''} ${c.creado_por_nombre}`.toLowerCase().includes(t)));
  }

  function descargar(bytes: BlobPart, nombre: string, mime: string): void {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const a = el('a');
    a.href = url;
    a.download = nombre;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  const hoy = (): string => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  /** Las áreas como polígonos para el shapefile (campos de ≤ 10 letras, límite del DBF). */
  function areasAShp(lista: ControlNube[]): FeatureCollection {
    return {
      type: 'FeatureCollection',
      features: lista.map((c) => ({
        type: 'Feature' as const,
        geometry: c.geometria as GeoJSON.Geometry,
        properties: {
          NOMBRE: c.nombre ?? 'Área',
          CREADO_POR: c.creado_por_nombre,
          FECHA: fechaExcel(c.creado_en),
          PUNTOS: c.resumen.puntos,
          INDIVIDUOS: c.resumen.animales_total,
          SUPERF_M2: c.resumen.superficie_m2,
          DENSIDAD: c.resumen.densidad_ind_m2,
          ESPECIES: c.resumen.especies.map((e) => `${etiquetaEspecie(e.especie)}: ${numero(e.animales)} ind., ${densidad(e.densidad_ind_m2)} ind/m²`).join(' | '),
          OBSERV: c.observaciones ?? '',
          ID: c.id,
        },
      })),
    };
  }

  /** CSV de las áreas: una fila por área y especie (y una de totales), con la densidad calculada ahora. */
  function controlesACsv(lista: ControlNube[]): string {
    const cab = ['Área', 'Creada por', 'Fecha', 'Puntos', 'Especie', 'Puntos con la especie', 'Individuos', 'Superficie (m²)', 'Densidad (ind/m²)', 'Observaciones', 'Id'];
    const filas: Array<Array<string | number | null>> = [];
    for (const c of lista) {
      const r = c.resumen;
      const base = [c.nombre ?? 'Área', c.creado_por_nombre, fechaExcel(c.creado_en), r.puntos];
      filas.push([...base, '(total)', r.puntos, r.animales_total, r.superficie_m2, r.densidad_ind_m2, c.observaciones ?? '', c.id]);
      for (const e of r.especies) filas.push([...base, etiquetaEspecie(e.especie), e.puntos, e.animales, e.superficie_m2, e.densidad_ind_m2, c.observaciones ?? '', c.id]);
    }
    return '﻿' + [cab, ...filas].map((f) => f.map(celdaCsv).join(';')).join('\r\n');
  }

  function seccionControles(lista: ControlNube[]): HTMLElement {
    const caja = el('section', 'datos-controles');
    const cab = el('div', 'datos-acciones');
    cab.append(el('h2', 'g-subtitulo', `Áreas (${lista.length})`));
    const exp = el('button', 'btn btn-suave btn-mini');
    exp.type = 'button';
    exp.insertAdjacentHTML('beforeend', iconoDescargar(14));
    exp.append(el('span', undefined, 'Exportar áreas CSV'));
    exp.addEventListener('click', () => {
      if (lista.length === 0) return mostrarAviso('No hay áreas con estos filtros.');
      descargar(controlesACsv(lista), `areas ${hoy()}.csv`, 'text/csv;charset=utf-8');
    });
    const expShp = el('button', 'btn btn-suave btn-mini');
    expShp.type = 'button';
    expShp.insertAdjacentHTML('beforeend', iconoDescargar(14));
    expShp.append(el('span', undefined, 'Exportar áreas SHP'));
    expShp.addEventListener('click', () => {
      if (lista.length === 0) return mostrarAviso('No hay áreas con estos filtros.');
      try {
        const a = exportarCapa('shp', `areas ${hoy()}`, areasAShp(lista));
        descargar(a.bytes as BlobPart, a.nombre, a.mime);
      } catch (e) {
        mostrarAviso(e instanceof Error ? e.message : 'No se pudo exportar.', 'error');
      }
    });
    if (puede('exportar_datos_csv')) cab.append(exp);
    if (puede('exportar_datos_shp')) cab.append(expShp);
    caja.append(cab, el('p', 'nota', 'Un área es un conjunto de puntos unidos. Densidad de una especie = individuos de la especie / superficie de los puntos donde aparece; la suma de las densidades por especie puede superar la total.'));

    const marco = el('div', 'datos-tabla-marco');
    const tabla = el('table', 'datos-tabla');
    const fila0 = el('tr');
    for (const [i, h] of ['Área', 'Creada por', 'Puntos', 'Individuos', 'Densidad total (ind/m²)'].entries()) {
      const th = el('th', i >= 2 ? 'num' : undefined, h);
      th.scope = 'col';
      fila0.append(th);
    }
    fila0.append(el('th', undefined, ''));
    const cabeza = el('thead');
    cabeza.append(fila0);
    tabla.append(cabeza);
    const cuerpo = el('tbody');
    for (const c of lista) {
      const tr = el('tr');
      const abierta = abiertosControl.has(c.id);
      const nom = el('div', 'datos-observado');
      const flecha = el('button', 'btn-icono datos-flecha');
      flecha.type = 'button';
      flecha.title = abierta ? 'Ocultar las especies' : 'Ver la densidad por especie';
      flecha.setAttribute('aria-label', flecha.title);
      flecha.setAttribute('aria-expanded', String(abierta));
      flecha.innerHTML = iconoFlechaDer(14);
      flecha.addEventListener('click', () => {
        if (!abiertosControl.delete(c.id)) abiertosControl.add(c.id);
        pintar();
      });
      nom.append(flecha, el('span', undefined, c.nombre ?? 'Área'));
      [nom, c.creado_por_nombre, numero(c.resumen.puntos), numero(c.resumen.animales_total), densidad(c.resumen.densidad_ind_m2)].forEach((v, i) => {
        const td = el('td', i >= 2 ? 'num' : undefined);
        td.append(v);
        tr.append(td);
      });
      const ac = el('td', 'datos-fila-acciones');
      ac.append(
        botonIcono('Ver en el mapa', iconoMira(16), () => window.dispatchEvent(new CustomEvent('spcam:ver-control', { detail: c.id }))),
        botonIcono('Deshacer área', iconoPapelera(16), () =>
          confirmar('¿Deshacer esta área?', `${c.nombre ?? 'El área'} dejará de existir y sus ${c.resumen.puntos} puntos volverán a estar sueltos. Los datos de los puntos no cambian.`, 'Deshacer área', 'coral', async () => {
            await deshacerControlNube(c.id);
            mostrarAviso('Área deshecha.');
            window.dispatchEvent(new CustomEvent('spcam:controles-cambiados'));
            await cargar();
          }), 'peligro'),
      );
      tr.append(ac);
      cuerpo.append(tr);
      if (abierta) {
        const det = el('tr', 'datos-detalle');
        const td = el('td');
        td.colSpan = 6;
        const mini = el('div', 'datos-mini');
        mini.append(el('p', 'nota', resumenEnUnaLinea(c) + (c.parcial ? ' (solo cuentan los puntos que ves)' : '')), tablaEspecies(c.resumen, etiquetaEspecie));
        td.append(mini);
        det.append(td);
        cuerpo.append(det);
      }
    }
    tabla.append(cuerpo);
    marco.append(tabla);
    caja.append(marco);
    return caja;
  }

  // Carga al abrir la pestaña (y cuando el mapa avisa de cambios)
  // Desde el mapa: «Ver estos N en la pestaña Datos» trae los mismos filtros
  window.addEventListener('spcam:ver-en-datos', (ev) => {
    filtros = copiarFiltros((ev as CustomEvent<FiltrosRegistros>).detail);
    texto = '';
    if (cargado && cargadoDesde !== null && !cargadoBasta(cargadoDesde, filtros)) void cargar();
    else if (cargado) pintar();
  });
  window.addEventListener('spcam:pestana', (ev) => {
    if ((ev as CustomEvent<string>).detail === 'datos') void cargar();
  });
  window.addEventListener('spcam:registros-cambiados', () => {
    if (!vista.hidden) void cargar();
  });
  window.addEventListener('spcam:controles-cambiados', () => {
    if (!vista.hidden) void cargar();
  });
  // Ajuste «Controles al abrir»: la fecha de partida de la tabla pasa a ser la nueva
  let desdeAntes = desdeVentana();
  window.addEventListener(EVENTO_VENTANA, () => {
    const d = desdeVentana();
    if (d === desdeAntes) return;
    desdeAntes = d;
    filtros.desde = d;
    if (!vista.hidden) void cargar(); // oculta, se descargará al abrir la pestaña con la nueva fecha
  });
  pintar();
  return vista;
}
