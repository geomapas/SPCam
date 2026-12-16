import L from 'leaflet';
import { OFFLINE } from '@/config';
import { borrarZona, espacioDisponible, hayOffline, listarZonas } from '@/data/mapaOffline/almacen';
import { descargarZona, medirMuestra, type Progreso } from '@/data/mapaOffline/descarga';
import { MAPAS_BASE } from '@/domain/capas';
import type { FuenteWms } from '@/domain/capas/catalogo';
import { nivelesDeZona, tamanoKm, type Limites } from '@/domain/mapaOffline/teselas';
import { CALIDADES, PESOS_POR_DEFECTO, estimar, formatoBytes, formatoNumero, type Calidad, type PesosTesela, type ZonaOffline } from '@/domain/mapaOffline/zonas';
import { mostrarAviso } from '@/ui/shared/aviso';
import { iconoCerrar, iconoImagen } from '@/ui/shared/iconos';
import { montarZoomCaja } from '@/ui/shared/herramientaZoomCaja';
import type { MapaApp } from '@/ui/shared/mapa';
import { abrirModal } from '@/ui/shared/modal';

export interface OrtofotoOffline {
  /** Cancela el dibujo o la configuración de una zona (no una descarga en curso). */
  detenerSeleccion(): void;
  /** Hay una descarga en marcha. */
  readonly descargando: boolean;
}

const fuenteOrtofoto = (): FuenteWms => {
  const f = MAPAS_BASE.find((m) => m.id === OFFLINE.fuente)?.fuente;
  if (!f || f.tipo !== 'wms') throw new Error('La ortofoto sin conexión necesita una fuente WMS');
  return f;
};

const fechaCorta = (t: number): string => new Date(t).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });

function describirZona(z: ZonaOffline): string {
  const { ancho, alto } = tamanoKm(z.limites);
  const km2 = ancho * alto;
  const area = km2 >= 10 ? `${Math.round(km2)} km²` : km2 >= 1 ? `${km2.toFixed(1).replace('.', ',')} km²` : `${Math.max(1, Math.round(km2 * 100))} ha`;
  return `${area} · ${formatoBytes(z.bytes)} · ${fechaCorta(z.creada)}`;
}

/**
 * Ortofoto sin conexión (solo APK). En Ajustes aparece «Ortofoto sin conexión»: abre la lista de zonas guardadas y permite descargar una
 * nueva. Para elegirla se arrastra un recuadro sobre el mapa (o se usa lo que se ve en pantalla); la app mide el peso real de unas
 * teselas, enseña el tamaño estimado y descarga recomprimiendo en JPEG con la calidad elegida.
 */
export function montarOrtofotoOffline(opts: {
  app: MapaApp;
  ajustes: { anadir(bloque: HTMLElement): void; cerrar(): void };
  /** Cierra las demás herramientas del mapa (medir, unir puntos, Google Maps) antes de empezar. */
  detenerOtras: () => void;
}): OrtofotoOffline | null {
  if (!hayOffline()) return null;
  const { app } = opts;
  const mapa = app.map;
  const fuente = fuenteOrtofoto();

  // ── Ajustes ──
  const bloque = document.createElement('div');
  bloque.className = 'aj-fila aj-offline';
  bloque.innerHTML = `<span class="aj-titulo">Ortofoto sin conexión</span>`;
  const abrir = document.createElement('button');
  abrir.type = 'button';
  abrir.className = 'btn btn-suave btn-mini';
  abrir.innerHTML = `<span style="display:inline-flex;margin-right:6px">${iconoImagen(14)}</span>`;
  abrir.append(document.createTextNode('Zonas'));
  bloque.append(abrir);
  opts.ajustes.anadir(bloque);
  abrir.addEventListener('click', () => {
    opts.ajustes.cerrar();
    void abrirListado();
  });

  // ── barra superior y panel inferior (se crean una vez) ──
  const barra = document.createElement('div');
  barra.className = 'medir-barra';
  barra.hidden = true;
  barra.innerHTML = `
    <div class="medir-caja vidrio" role="toolbar" aria-label="Ortofoto sin conexión">
      <div class="medir-titulo"><span class="etiqueta-sec">Ortofoto sin conexión</span><span class="medir-subtitulo"></span></div>
      <div class="medir-acciones">
        <button type="button" class="medir-guardar" data-accion="pantalla">Pantalla</button>
        <button type="button" class="medir-btn medir-cerrar" data-accion="cerrar" aria-label="Cerrar" title="Cerrar">${iconoCerrar(18)}</button>
      </div>
    </div>`;
  document.body.append(barra);
  const subtitulo = barra.querySelector<HTMLElement>('.medir-subtitulo')!;
  const botonPantalla = barra.querySelector<HTMLButtonElement>('[data-accion="pantalla"]')!;

  const panel = document.createElement('div');
  panel.className = 'zona-panel vidrio';
  panel.hidden = true;
  document.body.append(panel);

  // ── estado ──
  type Fase = 'inactiva' | 'dibujando' | 'configurando' | 'descargando';
  let fase: Fase = 'inactiva';
  let rectangulo: L.Rectangle | null = null;
  let control: AbortController | null = null;
  let bloqueoPantalla: { release(): Promise<void> } | null = null;
  let version = 0; // invalida las mediciones de muestra que llegan tarde

  const caja = montarZoomCaja({ mapa, alCaja: (b) => configurar(b) });

  const limitesDe = (b: L.LatLngBounds): Limites => ({ sur: b.getSouth(), oeste: b.getWest(), norte: b.getNorth(), este: b.getEast() });

  function dibujarRectangulo(l: Limites): void {
    rectangulo?.remove();
    rectangulo = L.rectangle(
      [
        [l.sur, l.oeste],
        [l.norte, l.este],
      ],
      { color: getComputedStyle(document.documentElement).getPropertyValue('--acento').trim() || '#16a34a', weight: 3, dashArray: '8 6', fillOpacity: 0.1, interactive: false },
    ).addTo(mapa);
  }

  function terminar(): void {
    version++;
    caja.detener();
    fase = 'inactiva';
    rectangulo?.remove();
    rectangulo = null;
    barra.hidden = true;
    panel.hidden = true;
    panel.replaceChildren();
    document.body.classList.remove('midiendo');
    app.suspenderConsulta(false);
    void bloqueoPantalla?.release().catch(() => undefined);
    bloqueoPantalla = null;
  }

  function iniciarSeleccion(): void {
    if (fase !== 'inactiva') return;
    opts.detenerOtras();
    fase = 'dibujando';
    mapa.closePopup();
    barra.hidden = false;
    botonPantalla.hidden = false;
    subtitulo.textContent = 'Arrastra un recuadro sobre la zona';
    panel.hidden = true;
    document.body.classList.add('midiendo');
    app.suspenderConsulta(true);
    caja.iniciar();
  }

  barra.querySelector('[data-accion="cerrar"]')!.addEventListener('click', () => {
    if (fase === 'descargando') control?.abort(); // la descarga se para y la zona queda «incompleta»
    else terminar();
  });
  botonPantalla.addEventListener('click', () => {
    if (fase !== 'dibujando' && fase !== 'configurando') return;
    caja.detener();
    configurar(mapa.getBounds());
  });

  // ── configuración de la zona ──
  function configurar(b: L.LatLngBounds): void {
    const limites = limitesDe(b);
    fase = 'configurando';
    dibujarRectangulo(limites);
    subtitulo.textContent = 'Elige la calidad y descarga';
    const mia = ++version;

    let calidad: Calidad = OFFLINE.calidadPorDefecto;
    let alejadas = true;
    let pesos: PesosTesela = { ...PESOS_POR_DEFECTO };
    let medido = false;
    let libre: number | null = null;

    panel.hidden = false;
    panel.replaceChildren();
    const { ancho, alto } = tamanoKm(limites);
    const titulo = document.createElement('div');
    titulo.className = 'zona-titulo';
    titulo.textContent = `Zona de ${ancho.toFixed(1).replace('.', ',')} × ${alto.toFixed(1).replace('.', ',')} km`;

    const nombre = document.createElement('input');
    nombre.type = 'text';
    nombre.className = 'campo-texto';
    nombre.maxLength = 40;
    nombre.placeholder = 'Nombre de la zona';
    nombre.setAttribute('aria-label', 'Nombre de la zona');
    void listarZonas().then((z) => {
      if (!nombre.value) nombre.value = `Zona ${z.length + 1}`;
    });

    const filaCalidad = document.createElement('div');
    filaCalidad.className = 'aj-fila';
    const etCalidad = document.createElement('span');
    etCalidad.className = 'aj-titulo';
    etCalidad.textContent = 'Calidad';
    const seg = document.createElement('div');
    seg.className = 'segmentado';
    const botonesCalidad = new Map<Calidad, HTMLButtonElement>();
    for (const c of CALIDADES) {
      const bt = document.createElement('button');
      bt.type = 'button';
      bt.className = 'seg-opcion';
      bt.textContent = c.texto;
      bt.addEventListener('click', () => {
        calidad = c.id;
        pintar();
      });
      botonesCalidad.set(c.id, bt);
      seg.append(bt);
    }
    filaCalidad.append(etCalidad, seg);

    const filaAlejadas = document.createElement('label');
    filaAlejadas.className = 'zona-casilla';
    const casilla = document.createElement('input');
    casilla.type = 'checkbox';
    casilla.checked = alejadas;
    casilla.addEventListener('change', () => {
      alejadas = casilla.checked;
      pintar();
    });
    const txtCasilla = document.createElement('span');
    txtCasilla.textContent = `Incluir también vistas más alejadas (zoom ${OFFLINE.zoomMinAlejado}–${OFFLINE.zoomMax - 1})`;
    filaAlejadas.append(casilla, txtCasilla);

    const resumen = document.createElement('div');
    resumen.className = 'zona-resumen';

    const acciones = document.createElement('div');
    acciones.className = 'zona-acciones';
    const cancelar = document.createElement('button');
    cancelar.type = 'button';
    cancelar.className = 'btn btn-suave';
    cancelar.textContent = 'Cancelar';
    cancelar.addEventListener('click', terminar);
    const otra = document.createElement('button');
    otra.type = 'button';
    otra.className = 'btn btn-suave';
    otra.textContent = 'Dibujar otra';
    otra.addEventListener('click', () => {
      version++;
      rectangulo?.remove();
      rectangulo = null;
      panel.hidden = true;
      fase = 'dibujando';
      subtitulo.textContent = 'Arrastra un recuadro sobre la zona';
      caja.iniciar();
    });
    const descargar = document.createElement('button');
    descargar.type = 'button';
    descargar.className = 'btn btn-acento';
    descargar.textContent = 'Descargar';
    acciones.append(cancelar, otra, descargar);

    panel.append(titulo, nombre, filaCalidad, filaAlejadas, resumen, acciones);

    const niveles = () => nivelesDeZona(OFFLINE.zoomMax, alejadas, OFFLINE.zoomMinAlejado);

    function pintar(): void {
      botonesCalidad.forEach((bt, c) => bt.setAttribute('aria-pressed', String(c === calidad)));
      const est = estimar(limites, niveles(), calidad, pesos);
      const demasiado = est.teselas > OFFLINE.maxTeselasZona;
      const noCabe = libre !== null && est.bytes > libre * 0.9;
      const partes = [`${formatoNumero(est.teselas)} teselas`, `${medido ? '' : '≈ '}${formatoBytes(est.bytes)}`];
      resumen.classList.toggle('zona-error', demasiado || noCabe);
      if (demasiado) resumen.textContent = `Zona demasiado grande (${partes[0]}). Dibuja un recuadro menor.`;
      else if (noCabe) resumen.textContent = `${partes.join(' · ')}. No hay espacio suficiente (quedan ${formatoBytes(libre!)}).`;
      else resumen.textContent = `${partes.join(' · ')}${medido ? '' : ' · calculando el peso real…'}`;
      descargar.disabled = demasiado || noCabe;
    }
    pintar();

    void espacioDisponible().then((e) => {
      if (mia !== version) return;
      libre = e?.libre ?? null;
      pintar();
    });
    void medirMuestra(fuente, limites, OFFLINE.zoomMax)
      .then((p) => {
        if (mia !== version) return;
        if (p) {
          pesos = p;
          medido = true;
        }
        pintar();
        if (!p) resumen.textContent += ' (sin conexión: tamaño aproximado)';
      })
      .catch(() => undefined);

    descargar.addEventListener('click', () => {
      const est = estimar(limites, niveles(), calidad, pesos);
      const zona: ZonaOffline = {
        id: crypto.randomUUID(),
        nombre: nombre.value.trim() || 'Zona sin nombre',
        creada: Date.now(),
        fuente: OFFLINE.fuente,
        limites,
        niveles: niveles(),
        calidad,
        total: est.teselas,
        hechas: 0,
        bytes: 0,
        estado: 'incompleta',
      };
      void ejecutarDescarga(zona);
    });
  }

  // ── descarga ──
  async function ejecutarDescarga(zona: ZonaOffline): Promise<void> {
    version++;
    caja.detener();
    opts.detenerOtras();
    fase = 'descargando';
    barra.hidden = false;
    botonPantalla.hidden = true;
    subtitulo.textContent = 'Descargando… no cierres la app';
    document.body.classList.add('midiendo');
    app.suspenderConsulta(true);
    dibujarRectangulo(zona.limites);

    panel.hidden = false;
    panel.replaceChildren();
    const titulo = document.createElement('div');
    titulo.className = 'zona-titulo';
    titulo.textContent = zona.nombre;
    const pista = document.createElement('div');
    pista.className = 'zona-barra';
    const relleno = document.createElement('div');
    relleno.className = 'zona-barra-relleno';
    pista.append(relleno);
    const texto = document.createElement('div');
    texto.className = 'zona-resumen';
    const parar = document.createElement('button');
    parar.type = 'button';
    parar.className = 'btn btn-suave btn-bloque';
    parar.textContent = 'Parar';
    panel.append(titulo, pista, texto, parar);

    control = new AbortController();
    parar.addEventListener('click', () => control?.abort());
    const alProgreso = (p: Progreso): void => {
      const pct = p.total > 0 ? Math.min(100, (p.hechas / p.total) * 100) : 0;
      relleno.style.width = `${pct}%`;
      texto.textContent = `${formatoNumero(p.hechas)} de ${formatoNumero(p.total)} · ${formatoBytes(p.bytes)}${p.fallos ? ` · ${p.fallos} con error` : ''}`;
    };
    alProgreso({ hechas: zona.hechas, total: zona.total, bytes: zona.bytes, fallos: 0 });

    try {
      const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
      bloqueoPantalla = (await nav.wakeLock?.request('screen')) ?? null; // la pantalla no se apaga mientras descarga
    } catch {
      bloqueoPantalla = null;
    }

    try {
      const r = await descargarZona(zona, fuente, control.signal, alProgreso);
      if (r === 'completa') {
        const final = await listarZonas().then((z) => z.find((x) => x.id === zona.id));
        mostrarAviso(`Zona «${zona.nombre}» guardada${final ? ` (${formatoBytes(final.bytes)})` : ''}. Ya la tienes sin conexión.`);
      } else if (r === 'cancelada') {
        mostrarAviso('Descarga parada. Puedes reanudarla en Ajustes › Ortofoto sin conexión.');
      } else {
        mostrarAviso('Se perdió la conexión. Reanuda la descarga cuando vuelva la cobertura (Ajustes › Ortofoto sin conexión).', 'error');
      }
    } catch (e) {
      console.warn('Error al descargar la zona', e);
      mostrarAviso('No se pudo completar la descarga. Puedes reanudarla desde Ajustes.', 'error');
    } finally {
      control = null;
      terminar();
    }
  }

  // ── lista de zonas ──
  async function abrirListado(): Promise<void> {
    const cont = document.createElement('div');
    cont.className = 'zonas-lista';
    const modal = abrirModal({
      etiqueta: 'Ajustes',
      titulo: 'Ortofoto sin conexión',
      contenido: cont,
      botones: [
        { texto: 'Cerrar' },
        {
          texto: 'Descargar zona nueva',
          clase: 'acento',
          alPulsar: (cerrar) => {
            cerrar();
            iniciarSeleccion();
          },
        },
      ],
    });

    const pintar = async (): Promise<void> => {
      const zonas = await listarZonas();
      cont.replaceChildren();
      const intro = document.createElement('p');
      intro.className = 'zonas-intro';
      const total = zonas.reduce((s, z) => s + z.bytes, 0);
      intro.textContent = zonas.length
        ? `${zonas.length} ${zonas.length === 1 ? 'zona guardada' : 'zonas guardadas'} · ocupan ${formatoBytes(total)} en el móvil.`
        : 'Aún no hay zonas guardadas. Descarga una mientras tengas cobertura para ver la ortofoto sin conexión.';
      cont.append(intro);
      for (const z of zonas) cont.append(filaZona(z));
    };

    const filaZona = (z: ZonaOffline): HTMLElement => {
      const fila = document.createElement('div');
      fila.className = 'zona-item';
      const info = document.createElement('div');
      info.className = 'zona-item-info';
      const n = document.createElement('div');
      n.className = 'zona-item-nombre';
      n.textContent = z.nombre;
      const d = document.createElement('div');
      d.className = 'zona-item-detalle';
      d.textContent = describirZona(z);
      info.append(n, d);
      if (z.estado === 'incompleta') {
        const chip = document.createElement('span');
        chip.className = 'chip-estado borrador';
        chip.textContent = `Incompleta · ${Math.floor((z.hechas / Math.max(1, z.total)) * 100)} %`;
        info.append(chip);
      }
      const bts = document.createElement('div');
      bts.className = 'zona-item-botones';
      const crear = (texto: string, clase: string, al: () => void): HTMLButtonElement => {
        const bt = document.createElement('button');
        bt.type = 'button';
        bt.className = `btn btn-mini ${clase}`;
        bt.textContent = texto;
        bt.addEventListener('click', al);
        return bt;
      };
      bts.append(
        crear('Ver', 'btn-suave', () => {
          modal.cerrar();
          const l = z.limites;
          const lim = L.latLngBounds([l.sur, l.oeste], [l.norte, l.este]);
          mapa.fitBounds(lim, { padding: [24, 24] });
          const marco = L.rectangle(lim, { color: getComputedStyle(document.documentElement).getPropertyValue('--acento').trim() || '#16a34a', weight: 3, dashArray: '8 6', fill: false, interactive: false }).addTo(mapa);
          window.setTimeout(() => marco.remove(), 3000);
        }),
      );
      if (z.estado === 'incompleta') {
        bts.append(
          crear('Reanudar', 'btn-acento', () => {
            modal.cerrar();
            void ejecutarDescarga(z);
          }),
        );
      }
      bts.append(crear('Borrar', 'btn-coral', () => confirmarBorrado(z, pintar)));
      fila.append(info, bts);
      return fila;
    };

    await pintar();
  }

  function confirmarBorrado(z: ZonaOffline, despues: () => Promise<void>): void {
    const p = document.createElement('p');
    p.className = 'zonas-intro';
    p.textContent = `Se borrará «${z.nombre}» y se liberarán ${formatoBytes(z.bytes)}. Para volver a verla sin conexión habrá que descargarla de nuevo.`;
    abrirModal({
      titulo: 'Borrar zona',
      contenido: p,
      botones: [
        { texto: 'Cancelar' },
        {
          texto: 'Borrar',
          clase: 'coral',
          alPulsar: async (cerrar) => {
            await borrarZona(z.id);
            cerrar();
            await despues();
          },
        },
      ],
    });
  }

  return {
    detenerSeleccion() {
      if (fase === 'dibujando' || fase === 'configurando') terminar();
    },
    get descargando() {
      return fase === 'descargando';
    },
  };
}
