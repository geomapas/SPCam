import { FORMULARIOS } from '@/config';
import {
  bloqueVisible,
  filaVacia,
  idControl,
  indexar,
  opcionesDe,
  preguntaVisible,
  validar,
  type BloqueDef,
  type FilaLocal,
  type FormularioLocal,
  type FotoLocal,
  type PreguntaDef,
  type GestorFormularios,
  type Indice,
  type Problema,
  type RegistroLocal,
  type Valor,
  textoAPoligono,
} from '@/domain/formularios';
import { cargarUmbrales, reglaQueSupera } from '@/data/api/alertasApi';
import { puede } from '@/domain/permisos';
import { usuarioActual } from '@/domain/sesion';
import { miUbicacion } from '@/domain/ubicacion';
import { nombreFoto } from '@/domain/nombres';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoMas, iconoMira, iconoPapelera } from '@/ui/shared/iconos';
import { abrirModal } from '@/ui/shared/modal';
import { crearHoja, crearPanelDeslizable } from '@/ui/shared/superficies';
import { procesarImagen, procesarLienzo } from '@/data/camara/imagen';
import { cargarMinimapa } from '@/data/camara/sello';
import { FOTOS } from '@/config';
import { MAPAS_BASE } from '@/domain/capas/catalogo';
import { abrirCamara } from './camaraFicha';
import { crearCampo, formatearCalculado } from './camposFicha';
import type { DibujoArea } from './dibujarArea';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/** Cómo se llama cada fila de un bloque repetible (por defecto «Fila»). */
const ROTULOS_FILA: Record<string, { uno: string; anadir: string; quitar: string }> = {
  ESPECIES_LANGOSTA: { uno: 'Especie', anadir: 'Añadir especie', quitar: 'Quitar la especie' },
};
const rotuloFila = (bloque: string) => ROTULOS_FILA[bloque] ?? { uno: 'Fila', anadir: 'Añadir fila', quitar: 'Quitar la fila' };

/** Bloque de una sola pregunta cuyo texto es el del bloque: el título ya lo dice, sobra la etiqueta. */
const mismoRotulo = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const claveDe = (bloque: string, filaUid: string | undefined, pregunta: string) => `${bloque}|${filaUid ?? ''}|${pregunta}`;

/** Lo que se ve de la ficha: bloques, filas y preguntas visibles. Si cambia, hay que repintar. */
function firma(ind: Indice, reg: RegistroLocal): string {
  const partes: string[] = [];
  for (const b of ind.bloques) {
    if (!bloqueVisible(ind, reg, b.codigo)) continue;
    partes.push(`#${b.codigo}`);
    for (const f of b.repetible ? (reg.filas[b.codigo] ?? []) : [undefined]) {
      for (const p of b.preguntas) if (preguntaVisible(ind, reg, p.codigo, f)) partes.push(claveDe(b.codigo, f?.uid, p.codigo));
    }
  }
  return partes.join(',');
}

export interface EditorFicha {
  /** Píxeles que tapa la ficha por abajo (0 si está cerrada o es la hoja modal de la web). */
  alturaOcupada(): number;
  /** Abre una ficha para rellenarla. */
  abrir(registro: RegistroLocal, formulario: FormularioLocal, opciones?: { desplegada?: boolean }): void;
  /** Se llama al completar una ficha (para refrescar la lista). */
  alCompletar(f: (r: RegistroLocal) => void): void;
  /** Se llama al cerrarse la ficha (por cualquier motivo, tras pedir el guardado). */
  alCerrar(f: (r: RegistroLocal | null) => void): void;
}

/** Hoja a pantalla casi completa con la ficha. Una sola, que se reutiliza. Se autoguarda: cerrar nunca pierde lo escrito. */
/**
 * Modo «web del gestor»: se edita una ficha ya guardada en la nube. No hay cámara ni ubicación (solo se pueden quitar fotos),
 * el técnico es el de la ficha y nada se da por guardado hasta que `guardar` termina bien (si falla, la ficha sigue abierta).
 */
export interface ModoWeb {
  tecnico: string;
  guardar(r: RegistroLocal): Promise<void>;
}

export function montarEditorFicha(opts: { gestor: GestorFormularios; dibujo?: DibujoArea; web?: ModoWeb }): EditorFicha {
  const { gestor } = opts;
  const aviso = el('button');
  aviso.hidden = true;
  let reg: RegistroLocal | null = null;
  let ind: Indice | null = null;
  let formulario: FormularioLocal | null = null;
  let ultimaFirma = '';
  let problemas: Problema[] = [];
  let mostrarErrores = false;
  let temporizador: number | null = null;
  /** Hay cambios sin guardar. Sin él, abrir una ficha y cerrarla no la toca (una ficha completa no vuelve a borrador). */
  let sucio = false;
  let guardando: Promise<void> = Promise.resolve();
  let alCompletar: (r: RegistroLocal) => void = () => undefined;
  let alCerrarFicha: (r: RegistroLocal | null) => void = () => undefined;
  let ultima: RegistroLocal | null = null;
  let fotosReg: FotoLocal[] = [];
  /** Fotos que se están preparando ahora mismo, por pregunta y fila (se pintan como «Procesando…»). */
  const enProceso = new Map<string, number>();
  const claveFoto = (codigo: string, filaUid: string | null): string => `${codigo}|${filaUid ?? ''}`;
  const cambiarProceso = (clave: string, delta: number): void => {
    const n = Math.max(0, (enProceso.get(clave) ?? 0) + delta);
    if (n === 0) enProceso.delete(clave);
    else enProceso.set(clave, n);
  };
  const totalEnProceso = (): number => [...enProceso.values()].reduce((a, b) => a + b, 0);
  const urls = new Map<string, string>();
  const urlDe = (f: FotoLocal): string => {
    let u = urls.get(f.id);
    if (!u) {
      u = URL.createObjectURL(f.blob);
      urls.set(f.id, u);
    }
    return u;
  };
  function soltarFotos(): void {
    for (const u of urls.values()) URL.revokeObjectURL(u);
    urls.clear();
    fotosReg = [];
  }

  const alCerrarHoja = (): void => {
    opts.dibujo?.cancelar(); // si se cerró la ficha con el dibujo abierto (otra superficie), se descarta el dibujo
    void guardarYa();
    soltarFotos();
    alCerrarFicha(ultima);
  };
  // En la app la ficha es una hoja deslizable no modal: se abre a media altura (el punto sigue visible en el mapa) y se despliega
  // deslizando hacia arriba. En la web de escritorio se mantiene la hoja modal de siempre.
  const panelApp = opts.web
    ? null
    : crearPanelDeslizable({ boton: aviso, titulo: 'Ficha de muestreo', alCerrar: alCerrarHoja, gestosCuerpo: true, claseRaiz: 'ficha-desliz' });
  const hoja = panelApp ?? crearHoja({ boton: aviso, titulo: 'Ficha de muestreo', alCerrar: alCerrarHoja });
  const raiz = hoja.cuerpo.closest(opts.web ? '.hoja' : '.desliz');
  if (opts.web) raiz?.classList.add('hoja-alta');
  const titulo = raiz?.querySelector<HTMLElement>('.hoja-titulo');

  const contenido = el('div', 'ficha');
  const estadoGuardado = el('span', 'nota', '');
  const botonCompletar = el('button', 'btn btn-acento', opts.web ? 'Guardar cambios' : 'Completar');
  botonCompletar.type = 'button';
  const pie = el('div', 'ficha-pie');
  pie.append(estadoGuardado, botonCompletar);
  hoja.cuerpo.append(contenido, pie);

  // ── Guardado automático ──
  function marcarGuardado(texto: string): void {
    estadoGuardado.textContent = texto;
  }
  function programarGuardado(): void {
    if (!reg) return;
    sucio = true;
    marcarGuardado('Guardando…');
    if (temporizador !== null) window.clearTimeout(temporizador);
    temporizador = window.setTimeout(() => void guardarYa(), FORMULARIOS.autoguardadoMs);
  }
  function guardarYa(): Promise<void> {
    if (temporizador !== null) {
      window.clearTimeout(temporizador);
      temporizador = null;
    }
    if (!reg || !ind || !sucio) return guardando;
    sucio = false;
    const r = reg;
    const i = ind;
    guardando = guardando
      .then(() => gestor.guardarRegistro(r, i))
      .then(() => {
        if (reg === r) marcarGuardado(opts.web ? 'Sin guardar en la nube' : 'Guardado en el dispositivo');
      })
      .catch(() => {
        sucio = true;
        mostrarAviso('No se pudo guardar la ficha en el dispositivo.', 'error');
        marcarGuardado('Sin guardar');
      });
    return guardando;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void guardarYa();
  });
  window.addEventListener('pagehide', () => void guardarYa());

  // ── Cambios del usuario ──
  function errorDe(clave: string): string | undefined {
    if (!mostrarErrores) return undefined;
    return problemas.find((p) => claveDe(p.bloque, p.filaUid, p.pregunta) === clave)?.mensaje;
  }
  function revalidar(): void {
    problemas = mostrarErrores && reg && ind ? validar(ind, reg) : [];
  }
  /** Actualiza los números calculados sin repintar (el campo que se está escribiendo conserva el foco). */
  function actualizarCalculados(): void {
    if (!reg || !ind) return;
    for (const nodo of contenido.querySelectorAll<HTMLElement>('[data-calc]')) {
      const [bloque, filaUid, pregunta] = (nodo.dataset['calc'] ?? '').split('|');
      const e = ind.preguntas.get(pregunta ?? '');
      if (!e || bloque === undefined) continue;
      const fila = filaUid ? (reg.filas[bloque] ?? []).find((f) => f.uid === filaUid) : undefined;
      nodo.textContent = formatearCalculado(fila ? fila.valores[e.pregunta.codigo] : reg.valores[e.pregunta.codigo], e.pregunta.unidad);
    }
    marcarAlertas();
  }
  /**
   * Reglas de alerta sobre cálculos (p. ej. densidad de la fila > 20): cada cajetín calculado que cumple una regla se pinta en rojo
   * y lleva debajo el aviso de que, al completar la ficha, se notificará. En bloques repetibles se evalúa fila a fila
   * (puede haber alerta por una especie y no por otra).
   */
  function marcarAlertas(): void {
    if (!reg || !formulario) return;
    contenido.querySelectorAll('.ficha-alerta-aviso').forEach((n) => n.remove());
    contenido.querySelectorAll('.ficha-calc.en-alerta').forEach((n) => n.classList.remove('en-alerta'));
    for (const nodo of contenido.querySelectorAll<HTMLElement>('[data-calc]')) {
      const [bloque, filaUid, pregunta] = (nodo.dataset['calc'] ?? '').split('|');
      if (bloque === undefined || pregunta === undefined) continue;
      const valor = filaUid ? (reg.filas[bloque] ?? []).find((f) => f.uid === filaUid)?.valores[pregunta] : reg.valores[pregunta];
      const regla = reglaQueSupera(formulario.id_formulario, pregunta, valor);
      const caja = nodo.closest<HTMLElement>('.ficha-calc');
      const campo = nodo.closest<HTMLElement>('.ficha-campo');
      if (!regla || !caja || !campo) continue;
      caja.classList.add('en-alerta');
      const aviso = el('div', 'ficha-alerta-aviso');
      aviso.textContent = `Por encima del umbral (${regla.operador} ${new Intl.NumberFormat('es-ES').format(regla.umbral)}). Al guardar y confirmar la ficha se avisará a los gestores.`;
      campo.append(aviso);
    }
  }
  /** Tras cualquier cambio: recalcula, repinta solo si cambió lo visible (o si se pide) y programa el guardado. */
  function cambio(repintar = false): void {
    if (!reg || !ind) return;
    gestor.recalcularFicha(reg, ind);
    revalidar();
    const nueva = firma(ind, reg);
    if (repintar || nueva !== ultimaFirma || mostrarErrores) pintar();
    else actualizarCalculados();
    programarGuardado();
  }
  function poner(b: BloqueDef, fila: FilaLocal | undefined, codigo: string, v: Valor, tecleo: boolean): void {
    if (!reg) return;
    (fila ? fila.valores : reg.valores)[codigo] = v;
    void b;
    cambio(!tecleo);
  }

  // ── Pintado ──
  /** «Datos de inicio»: informativo y compacto (id automático, fecha y hora, técnico, coordenadas). */
  function pintarInicio(): HTMLElement {
    const r = reg as RegistroLocal;
    const sec = el('section', 'ficha-bloque');
    const cab = el('div', 'seccion-cab');
    cab.append(el('h3', 'etiqueta-sec', 'Datos de inicio'));
    sec.append(cab);
    const e = errorDe(claveDe('', undefined, 'ubicacion'));
    const caja = el('div', `ficha-inicio${e ? ' con-error' : ''}`);
    const celda = (rotulo: string, valor: string, clase = 'inicio-valor') => {
      const c = el('div', 'inicio-celda');
      c.append(el('div', 'inicio-rotulo', rotulo), el('div', clase, valor));
      return c;
    };
    const fecha = new Date(r.fecha_hora).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    caja.append(celda('Id del control', idControl(r), 'inicio-valor dato-mono'), celda('Fecha y hora', fecha));
    const coord = ubicando
      ? 'Buscando ubicación…'
      : r.lat !== null && r.lon !== null
        ? `${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}${r.precision_m !== null ? ` · ±${Math.round(r.precision_m)} m` : ''}`
        : 'Sin ubicación';
    const filaCoord = celda('Coordenadas *', coord, 'inicio-valor dato-mono');
    filaCoord.classList.add('inicio-ancha');
    const b = el('button', 'btn btn-suave btn-mini');
    b.type = 'button';
    b.disabled = ubicando || !puede('ver_mi_ubicacion');
    b.hidden = !!opts.web; // en la web no se cambia la ubicación: es la del punto donde se hizo el control
    b.insertAdjacentHTML('beforeend', iconoMira(14));
    b.append(el('span', undefined, r.lat === null ? 'Obtener' : 'Actualizar'));
    b.addEventListener('click', () => void ubicar());
    filaCoord.append(b);
    caja.append(filaCoord);
    const tec = celda('Técnico controlador', opts.web?.tecnico ?? usuarioActual().nombre);
    tec.classList.add('inicio-ancha');
    caja.append(tec);
    sec.append(caja);
    if (e) sec.append(el('div', 'ficha-error', e));
    return sec;
  }

  async function anadirFotos(codigo: string, filaUid: string | null, archivos: File[]): Promise<void> {
    const r = reg;
    if (!r) return;
    const clave = claveFoto(codigo, filaUid);
    cambiarProceso(clave, archivos.length);
    pintar();
    try {
      for (const a of archivos) {
        try {
          const blob = await procesarImagen(a);
          const f = await gestor.anadirFoto(r, codigo, filaUid, blob);
          if (reg === r) fotosReg.push(f); // si se cerró la ficha mientras se procesaba, la foto ya está guardada
        } finally {
          cambiarProceso(clave, -1);
          if (reg === r) pintar();
        }
      }
    } catch (e) {
      mostrarAviso(e instanceof Error ? e.message : 'No se pudo guardar la foto.', 'error');
    }
    if (reg === r) {
      programarGuardado();
      pintar();
    }
  }
  /**
   * Lo lento del sello (posición actual y fondo del minimapa) se pide mientras la cámara está abierta, para que al
   * disparar ya esté listo. Nunca falla: sin posición se usa la de la ficha y sin minimapa se dibuja un fondo liso.
   */
  async function prepararSello(r: RegistroLocal): Promise<{ lat: number | null; lon: number | null; minimapa: ImageBitmap | null }> {
    let lat = r.lat;
    let lon = r.lon;
    try {
      const fuente = MAPAS_BASE.find((m) => m.id === 'pnoa')?.minimapa;
      const quiereMapa = FOTOS.sello.activo && FOTOS.sello.minimapa && fuente;
      // El fondo del minimapa se baja YA desde el punto del control (si lo tiene), a la vez que se pide la posición: antes se esperaba
      // primero al GPS (hasta 2,5 s) y luego a la red (hasta 3 s), y la foto tardaba 5-6 s en estar lista.
      const conControl = r.lat !== null && r.lon !== null;
      const mapaYa = quiereMapa && conControl ? cargarMinimapa(r.lat!, r.lon!, fuente) : null;
      // Si la ficha ya tiene su punto (se toma al crearla), no se espera al GPS: las fotos se sellan con ese punto.
      if (!conControl && puede('ver_mi_ubicacion')) {
        const p = await Promise.race([miUbicacion().catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 1500))]);
        if (p) {
          lat = p.lat;
          lon = p.lon;
        }
      }
      const minimapa = mapaYa
        ? await mapaYa
        : quiereMapa && lat !== null && lon !== null
          ? await cargarMinimapa(lat, lon, fuente)
          : null;
      return { lat, lon, minimapa };
    } catch {
      return { lat, lon, minimapa: null };
    }
  }
  /** Foto con la cámara de la app: se imprime el sello (id, fecha y hora, coordenadas, minimapa y rumbo) y se guarda. */
  async function hacerFoto(codigo: string, filaUid: string | null): Promise<void> {
    const r = reg;
    if (!r || !ind) return;
    const previo = prepararSello(r); // en paralelo con la cámara abierta
    const tomada = await abrirCamara();
    if (!tomada || reg !== r) {
      void previo.then((p) => p.minimapa?.close());
      pintar();
      return;
    }
    const fecha = new Date();
    const numero = await gestor.reservarNumeroFoto(r);
    const clave = claveFoto(codigo, filaUid);
    cambiarProceso(clave, 1);
    pintar(); // la celda «Procesando…» sale ya, sin esperar al sello
    let minimapa: ImageBitmap | null = null;
    try {
      const sello = await previo;
      minimapa = sello.minimapa;
      const { lat, lon } = sello;
      const cuadricula = r.valores['cuadricula'];
      const datosSello = {
        datos: { idControl: nombreFoto(idControl(r), numero), cuadricula: typeof cuadricula === 'string' && cuadricula ? cuadricula : null, fecha, lat, lon, azimut: tomada.azimut },
        minimapa,
      };
      const blob = tomada.lienzo ? await procesarLienzo(tomada.lienzo, datosSello) : await procesarImagen(tomada.imagen!, datosSello);
      const f = await gestor.anadirFoto(r, codigo, filaUid, blob, { lat, lon, azimut: tomada.azimut, fecha: fecha.getTime(), numero });
      if (reg === r) fotosReg.push(f);
    } catch (e) {
      mostrarAviso(e instanceof Error ? e.message : 'No se pudo guardar la foto.', 'error');
    } finally {
      minimapa?.close();
      cambiarProceso(clave, -1);
    }
    if (reg === r) {
      programarGuardado();
      pintar();
    }
  }
  /** Dibuja (o edita) el área de una pregunta GEOMETRIA en el mapa; la ficha se oculta mientras tanto y el polígono se guarda en ella. */
  async function dibujarArea(b: BloqueDef, fila: FilaLocal | undefined, p: PreguntaDef): Promise<void> {
    const r = reg;
    if (!r || !opts.dibujo) return;
    const filas = r.filas[b.codigo] ?? [];
    const titulo = fila ? `${rotuloFila(b.codigo).uno} ${filas.indexOf(fila) + 1}` : p.texto;
    const resultado = await opts.dibujo.dibujar({
      titulo,
      inicial: textoAPoligono(fila ? fila.valores[p.codigo] : r.valores[p.codigo]),
      centro: r.lat !== null && r.lon !== null ? { lat: r.lat, lon: r.lon } : null,
    });
    if (reg !== r || resultado === undefined) return;
    poner(b, fila, p.codigo, resultado, false);
  }
  function quitarFoto(f: FotoLocal): void {
    fotosReg = fotosReg.filter((x) => x.id !== f.id);
    const u = urls.get(f.id);
    if (u) URL.revokeObjectURL(u);
    urls.delete(f.id);
    void gestor.quitarFotos([f.id]);
    programarGuardado();
    pintar();
  }

  function pintarPregunta(b: BloqueDef, fila: FilaLocal | undefined, codigo: string): HTMLElement | null {
    if (!reg || !ind) return null;
    const e = ind.preguntas.get(codigo);
    if (!e || !preguntaVisible(ind, reg, codigo, fila)) return null;
    const clave = claveDe(b.codigo, fila?.uid, codigo);
    const campo = crearCampo({
      ind,
      pregunta: e.pregunta,
      valor: fila ? fila.valores[codigo] : reg.valores[codigo],
      clave,
      error: errorDe(clave),
      // Bloque «Fotos» (una sola pregunta de foto, fuera de filas): el título del bloque ya lo dice.
      sinEtiqueta: !fila && b.preguntas.length === 1 && (e.pregunta.tipo_respuesta === 'FOTO' || mismoRotulo(b.titulo, e.pregunta.texto)),
      alCambiar: (v, tecleo) => poner(b, fila, codigo, v, tecleo),
      fotos:
        e.pregunta.tipo_respuesta === 'FOTO'
          ? {
              lista: fotosReg.filter((f) => f.pregunta === codigo && f.filaUid === (fila?.uid ?? null)),
              total: fotosReg.length + totalEnProceso(),
              pendientes: enProceso.get(claveFoto(codigo, fila?.uid ?? null)) ?? 0,
              urlDe,
              anadir: opts.web ? undefined : (archivos) => anadirFotos(codigo, fila?.uid ?? null, archivos),
              hacerFoto: opts.web ? undefined : () => hacerFoto(codigo, fila?.uid ?? null),
              quitar: quitarFoto,
            }
          : undefined,
      area:
        e.pregunta.tipo_respuesta === 'GEOMETRIA'
          ? { dibujar: () => void dibujarArea(b, fila, e.pregunta), quitar: () => poner(b, fila, codigo, null, false) }
          : undefined,
    });
    // Los calculados se localizan por «bloque|fila|pregunta» para actualizarlos sin repintar.
    const calc = campo.querySelector<HTMLElement>('[data-calc]');
    if (calc) calc.dataset['calc'] = clave;
    return campo;
  }

  function resumenFila(b: BloqueDef, fila: FilaLocal): string {
    if (!ind) return '';
    for (const p of b.preguntas) {
      if (p.tipo_respuesta !== 'OPCION') continue;
      const v = fila.valores[p.codigo];
      const op = opcionesDe(ind, p).find((o) => o.codigo === v);
      if (op) return op.etiqueta.split(' (')[0] ?? op.etiqueta;
    }
    return '';
  }

  function confirmarQuitarFila(b: BloqueDef, i: number): void {
    const ventana = abrirModal({
      etiqueta: b.titulo,
      titulo: `¿${rotuloFila(b.codigo).quitar} ${i + 1}?`,
      contenido: el('p', 'nota', 'Se borrarán los datos introducidos en ella.'),
      botones: [
        { texto: 'Cancelar' },
        {
          texto: 'Quitar',
          clase: 'coral',
          alPulsar: () => {
            const quitada = reg?.filas[b.codigo]?.splice(i, 1)[0];
            if (quitada) {
              const suyas = fotosReg.filter((f) => f.filaUid === quitada.uid);
              fotosReg = fotosReg.filter((f) => f.filaUid !== quitada.uid);
              for (const f of suyas) {
                const u = urls.get(f.id);
                if (u) URL.revokeObjectURL(u);
                urls.delete(f.id);
              }
              void gestor.quitarFotos(suyas.map((f) => f.id));
            }
            ventana.cerrar();
            cambio(true);
          },
        },
      ],
    });
  }

  interface Agrupacion {
    /** Preguntas OPCION_MULTIPLE de las que cuelgan otras del mismo bloque → se pintan como interruptores. */
    maestras: Set<string>;
    /** Preguntas que se pintan dentro de un grupo (dependientes y notas compartidas). */
    ocultas: Set<string>;
  }
  function agrupar(b: BloqueDef): Agrupacion {
    const maestras = new Set<string>();
    const ocultas = new Set<string>();
    for (const m of b.preguntas) {
      if (m.tipo_respuesta !== 'OPCION_MULTIPLE') continue;
      const deps = b.preguntas.filter((p) => p.condicion?.pregunta === m.codigo);
      if (deps.length === 0) continue;
      maestras.add(m.codigo);
      for (const d of deps) ocultas.add(d.codigo);
      for (const e of notasCompartidas(b, m)) ocultas.add(e.codigo);
    }
    return { maestras, ocultas };
  }
  /** Observaciones sin condición cuyo código nombra al grupo (p. ej. observaciones_mantodeos_ensiferos). */
  function notasCompartidas(b: BloqueDef, m: PreguntaDef): PreguntaDef[] {
    if (!ind) return [];
    const codigos = opcionesDe(ind, m).filter((o) => !o.excluyente).map((o) => o.codigo.toLowerCase());
    return b.preguntas.filter(
      (p) => !p.condicion && p.tipo_respuesta === 'TEXTO' && codigos.some((c) => c.length >= 4 && p.codigo.toLowerCase().includes(c)),
    );
  }

  /** Cada opción es un interruptor; al activarla se despliegan, justo debajo y sombreadas, sus preguntas. */
  function pintarGrupos(b: BloqueDef, m: PreguntaDef, g: Agrupacion): HTMLElement {
    const r = reg as RegistroLocal;
    void g;
    const opciones = opcionesDe(ind as Indice, m).filter((o) => !o.excluyente);
    const marcadas = new Set(Array.isArray(r.valores[m.codigo]) ? (r.valores[m.codigo] as string[]) : []);
    const notas = notasCompartidas(b, m);
    const caja = el('div', 'ficha-grupos');
    caja.setAttribute('role', 'group');
    caja.setAttribute('aria-label', m.texto);
    for (const op of opciones) {
      const activo = marcadas.has(op.codigo);
      const unidad = el('div', 'ficha-grupo');
      const cab = el('label', 'casilla-fila ficha-grupo-cab');
      const caja2 = el('span', 'interruptor');
      const input = el('input');
      input.type = 'checkbox';
      input.checked = activo;
      input.dataset['foco'] = `${b.codigo}||${m.codigo}:${op.codigo}`;
      input.setAttribute('aria-label', op.etiqueta);
      input.addEventListener('change', () => {
        const nuevas = new Set(marcadas);
        if (input.checked) nuevas.add(op.codigo);
        else nuevas.delete(op.codigo);
        r.valores[m.codigo] = opciones.filter((x) => nuevas.has(x.codigo)).map((x) => x.codigo);
        // Las observaciones compartidas se borran cuando ya no queda activo ninguno de los grupos a los que pertenecen.
        for (const n of notas) {
          const quedan = opciones.some((x) => nuevas.has(x.codigo) && n.codigo.toLowerCase().includes(x.codigo.toLowerCase()));
          if (!quedan) r.valores[n.codigo] = null;
        }
        cambio(true);
      });
      caja2.append(input, el('span', 'interruptor-pista'));
      cab.append(el('span', undefined, op.etiqueta), caja2);
      unidad.append(cab);
      if (activo) {
        const panel = el('div', 'ficha-fila');
        for (const d of b.preguntas.filter((p) => p.condicion?.pregunta === m.codigo && p.condicion.valores.includes(op.codigo))) {
          const c = pintarPregunta(b, undefined, d.codigo);
          if (c) panel.append(c);
        }
        // Nota compartida por varios grupos: va en el último grupo activo de los que nombra.
        for (const n of notas) {
          const suyos = opciones.filter((x) => marcadas.has(x.codigo) && n.codigo.toLowerCase().includes(x.codigo.toLowerCase()));
          if (suyos[suyos.length - 1]?.codigo === op.codigo) {
            const c = pintarPregunta(b, undefined, n.codigo);
            if (c) panel.append(c);
          }
        }
        if (panel.childElementCount > 0) unidad.append(panel);
      }
      caja.append(unidad);
    }
    return caja;
  }

  function pintarBloque(b: BloqueDef): HTMLElement | null {
    if (!reg || !ind || !bloqueVisible(ind, reg, b.codigo)) return null;
    if (b.preguntas.every((p) => p.tipo_respuesta === 'CALCULADO')) return null; // solo cálculos (p. ej. el resumen): no se muestra
    const sec = el('section', 'ficha-bloque');
    const cab = el('div', 'seccion-cab');
    cab.append(el('h3', 'etiqueta-sec', b.titulo));
    if (b.repetible) cab.append(el('span', 'chip-mono', String((reg.filas[b.codigo] ?? []).length)));
    sec.append(cab);
    if (!b.repetible) {
      const unica = b.preguntas.length === 1 ? b.preguntas[0] : undefined;
      if (unica && unica.tipo_respuesta === 'SI_NO' && mismoRotulo(b.titulo, unica.texto)) {
        // «Presencia de…»: el interruptor va en la propia cabecera, a la derecha.
        const campo = pintarPregunta(b, undefined, unica.codigo);
        if (campo) cab.append(campo);
        return sec;
      }
      const g = agrupar(b);
      for (const p of b.preguntas) {
        if (g.ocultas.has(p.codigo)) continue; // se pintan dentro de su grupo
        if (g.maestras.has(p.codigo)) sec.append(pintarGrupos(b, p, g));
        else sec.append(pintarPregunta(b, undefined, p.codigo) ?? '');
      }
      return sec;
    }
    const filas = reg.filas[b.codigo] ?? [];
    const errorBloque = errorDe(claveDe(b.codigo, undefined, ''));
    filas.forEach((fila, i) => {
      const tarjeta = el('div', 'ficha-fila');
      const cabFila = el('div', 'ficha-fila-cab');
      const rotulo = el('div', 'ficha-fila-titulo');
      rotulo.append(el('span', 'chip-mono', `${rotuloFila(b.codigo).uno} ${i + 1}`), el('span', 'fila-sub', resumenFila(b, fila)));
      const quitar = el('button', 'btn-icono peligro');
      quitar.type = 'button';
      quitar.title = `${rotuloFila(b.codigo).quitar} ${i + 1}`;
      quitar.setAttribute('aria-label', quitar.title);
      quitar.innerHTML = iconoPapelera(16);
      quitar.addEventListener('click', () => confirmarQuitarFila(b, i));
      cabFila.append(rotulo, quitar);
      tarjeta.append(cabFila);
      for (const p of b.preguntas) tarjeta.append(pintarPregunta(b, fila, p.codigo) ?? '');
      sec.append(tarjeta);
    });
    if (errorBloque) sec.append(el('div', 'ficha-error', errorBloque));
    const puedeAnadir = b.max_filas === null || filas.length < b.max_filas;
    const anadir = el('button', 'btn btn-suave btn-bloque');
    anadir.type = 'button';
    anadir.disabled = !puedeAnadir;
    anadir.insertAdjacentHTML('beforeend', iconoMas(14));
    anadir.append(el('span', undefined, rotuloFila(b.codigo).anadir));
    anadir.addEventListener('click', () => {
      if (!reg || !ind) return;
      (reg.filas[b.codigo] ??= []).push(filaVacia(ind, b));
      cambio(true);
    });
    sec.append(anadir);
    return sec;
  }

  function pintar(): void {
    if (!reg || !ind) return;
    const alto = hoja.cuerpo.scrollTop;
    const foco = (document.activeElement as HTMLElement | null)?.dataset?.['foco'];
    const seleccion = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement
      ? document.activeElement.selectionStart
      : null;
    contenido.replaceChildren(pintarInicio());
    for (const b of ind.bloques) {
      const s = pintarBloque(b);
      if (s) contenido.append(s);
    }
    ultimaFirma = firma(ind, reg);
    marcarAlertas();
    hoja.cuerpo.scrollTop = alto;
    if (foco) {
      const nuevo = contenido.querySelector<HTMLElement>(`[data-foco="${CSS.escape(foco)}"]`);
      nuevo?.focus({ preventScroll: true });
      if (nuevo instanceof HTMLInputElement && seleccion !== null && nuevo.type === 'text') nuevo.setSelectionRange(seleccion, seleccion);
    }
  }

  // ── Ubicación ──
  let ubicando = false;
  async function ubicar(): Promise<void> {
    if (!reg || ubicando) return;
    const r = reg;
    ubicando = true;
    pintar();
    try {
      const p = await miUbicacion();
      if (reg === r) {
        r.lat = p.lat;
        r.lon = p.lon;
        r.precision_m = p.acc;
        programarGuardado();
      }
    } catch (e) {
      mostrarAviso(e instanceof Error ? e.message : 'No se pudo obtener la ubicación.', 'error');
    } finally {
      ubicando = false;
      if (reg === r) {
        revalidar();
        pintar();
      }
    }
  }

  // ── Completar ──
  botonCompletar.addEventListener('click', () => {
    if (!reg || !ind) return;
    gestor.recalcularFicha(reg, ind);
    problemas = validar(ind, reg);
    mostrarErrores = true;
    if (problemas.length > 0) {
      pintar();
      const n = problemas.length;
      mostrarAviso(n === 1 ? 'Falta 1 dato por revisar.' : `Faltan ${n} datos por revisar.`, 'error');
      const primero = contenido.querySelector<HTMLElement>('.con-error');
      primero?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    reg.estado = 'COMPLETO';
    const r = reg;
    const i = ind;
    const web = opts.web;
    void gestor
      .guardarRegistro(r, i, { esEdicion: false })
      .then(() => web?.guardar(r))
      .then(
        () => {
          if (!web) mostrarAviso('Ficha completada y guardada en el dispositivo.');
          reg = null; // evita que el cierre vuelva a guardarla como edición
          hoja.cerrar();
          alCompletar(r);
        },
        (e: unknown) => mostrarAviso(web && e instanceof Error ? e.message : 'No se pudo guardar la ficha.', 'error'),
      );
  });

  return {
    alturaOcupada() {
      return panelApp ? panelApp.alturaOcupada() : 0;
    },
    alCompletar(f) {
      alCompletar = f;
    },
    alCerrar(f) {
      alCerrarFicha = f;
    },
    abrir(registro, formularioLocal, opciones) {
      reg = registro;
      ultima = registro;
      formulario = formularioLocal;
      ind = indexar(formularioLocal.definicion);
      problemas = [];
      mostrarErrores = false;
      sucio = false;
      soltarFotos();
      gestor.recalcularFicha(reg, ind);
      if (titulo) titulo.textContent = formulario.nombre;
      botonCompletar.hidden = false;
      marcarGuardado(opts.web ? 'Los cambios se guardan al pulsar «Guardar cambios»' : registro.estado === 'COMPLETO' ? 'Completa' : 'Guardado en el dispositivo');
      pintar();
      // Umbrales de alerta al día (la primera vez, o si al arrancar no había sesión): si cambian, se repinta para mostrar/colorear la densidad.
      void cargarUmbrales().then(() => (reg === registro ? pintar() : undefined));
      if (panelApp && opciones?.desplegada) panelApp.abrirGrande();
      else hoja.abrir();
      // El fondo del minimapa del sello se baja ya, al abrir la ficha: así, al hacer la primera foto, ya está listo.
      const fuenteMini = MAPAS_BASE.find((m) => m.id === 'pnoa')?.minimapa;
      if (!opts.web && FOTOS.sello.activo && FOTOS.sello.minimapa && fuenteMini && registro.lat !== null && registro.lon !== null) {
        void cargarMinimapa(registro.lat, registro.lon, fuenteMini).then((b) => b?.close());
      }
      void gestor.listarFotos(registro.id).then((l) => {
        if (reg === registro) {
          fotosReg = l;
          pintar();
        }
      });
      if (!opts.web && registro.lat === null && puede('ver_mi_ubicacion')) void ubicar();
    },
  };
}
