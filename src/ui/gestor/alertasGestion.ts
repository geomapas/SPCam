import {
  borrarReglaAlerta,
  cargarConfigAlertas,
  guardarDestinatarioAlerta,
  guardarReglaAlerta,
  type ConfigAlertas,
  type Destinatario,
  type Regla,
} from '@/data/api/alertasApi';
import { mostrarAviso } from '@/ui/shared/aviso';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
const OPERADORES: Array<[string, string]> = [
  ['>', 'es mayor que'],
  ['>=', 'es mayor o igual que'],
  ['<', 'es menor que'],
  ['<=', 'es menor o igual que'],
];
const aviso = (e: unknown): void => mostrarAviso(e instanceof Error ? e.message : 'No se pudo guardar el cambio.', 'error');

/**
 * Gestión → «Alertas»: reglas (formulario + campo numérico + condición + umbral) y quién las recibe (correo / push).
 * Las reglas son genéricas para poder añadir más adelante otras condiciones (p. ej. una especie concreta).
 */
export function montarAlertasGestion(contenedor: HTMLElement): void {
  const reglasCaja = el('div', 'datos-tarjeta');
  const destCaja = el('div', 'datos-tarjeta');
  contenedor.append(
    el('p', 'nota', 'Cuando un técnico completa una ficha que cumple una regla, se crea una alerta para cada destinatario activo. Los cambios se guardan al momento.'),
    el('h2', 'etiqueta-sec', 'Reglas'),
    reglasCaja,
    el('h2', 'etiqueta-sec', 'Quién recibe las alertas'),
    destCaja,
  );

  async function cargar(): Promise<void> {
    reglasCaja.replaceChildren(el('p', 'nota', 'Cargando…'));
    try {
      pintar(await cargarConfigAlertas());
    } catch (e) {
      reglasCaja.replaceChildren(el('p', 'nota', e instanceof Error ? e.message : 'No se pudo cargar. Revisa la conexión.'));
    }
  }

  function pintar(c: ConfigAlertas): void {
    reglasCaja.replaceChildren();
    for (const r of c.reglas) reglasCaja.append(filaRegla(c, r));
    const nueva = el('button', 'btn btn-suave btn-mini', 'Añadir regla');
    nueva.type = 'button';
    nueva.addEventListener('click', () => {
      const f = c.formularios.find((x) => x.campos.length > 0);
      if (!f) return mostrarAviso('Ningún formulario tiene campos numéricos para vigilar.', 'error');
      const base = { id_regla: null, nombre: 'Nueva regla', id_formulario: f.id_formulario, pregunta: f.campos[0]!.codigo, operador: '>', umbral: 0, activa: false };
      void guardarReglaAlerta(base).then(() => cargar(), aviso);
    });
    reglasCaja.append(nueva);

    destCaja.replaceChildren();
    const tabla = el('table', 'datos-tabla');
    const cab = el('tr');
    for (const t of ['Usuario', 'Recibe alertas', 'Correo', 'Push (próximamente)']) cab.append(el('th', undefined, t));
    const cabeza = el('thead');
    cabeza.append(cab);
    const cuerpo = el('tbody');
    for (const d of c.destinatarios) cuerpo.append(filaDestinatario(d));
    tabla.append(cabeza, cuerpo);
    const marco = el('div', 'datos-tabla-marco');
    marco.append(tabla);
    destCaja.append(marco, el('p', 'nota', 'El correo se envía si está configurado en Azure; la notificación push llegará más adelante. Las alertas aparecen siempre en la campana de la web y en la pestaña Fichas del móvil.'));
  }

  function filaRegla(c: ConfigAlertas, r: Regla): HTMLElement {
    const caja = el('div', 'regla-fila');
    const estado = { ...r };
    const guardar = (): void => {
      void guardarReglaAlerta(estado).catch(aviso);
    };
    const nombre = el('input', 'campo-texto');
    nombre.type = 'text';
    nombre.maxLength = 100;
    nombre.value = r.nombre;
    nombre.setAttribute('aria-label', 'Nombre de la regla');
    nombre.addEventListener('change', () => {
      estado.nombre = nombre.value.trim() || r.nombre;
      guardar();
    });

    const selForm = el('select', 'campo-texto');
    selForm.setAttribute('aria-label', 'Formulario');
    for (const f of c.formularios.filter((x) => x.campos.length > 0)) selForm.append(new Option(f.nombre, f.id_formulario));
    selForm.value = r.id_formulario;
    const selCampo = el('select', 'campo-texto');
    selCampo.setAttribute('aria-label', 'Campo');
    const pintarCampos = (): void => {
      selCampo.replaceChildren();
      const f = c.formularios.find((x) => x.id_formulario === selForm.value);
      for (const k of f?.campos ?? []) selCampo.append(new Option(k.unidad ? `${k.texto} (${k.unidad})` : k.texto, k.codigo));
      if (f?.campos.some((k) => k.codigo === estado.pregunta)) selCampo.value = estado.pregunta;
    };
    pintarCampos();
    selForm.addEventListener('change', () => {
      estado.id_formulario = selForm.value;
      pintarCampos();
      estado.pregunta = selCampo.value;
      guardar();
    });
    selCampo.addEventListener('change', () => {
      estado.pregunta = selCampo.value;
      guardar();
    });

    const selOp = el('select', 'campo-texto');
    selOp.setAttribute('aria-label', 'Condición');
    for (const [v, t] of OPERADORES) selOp.append(new Option(t, v));
    selOp.value = r.operador;
    selOp.addEventListener('change', () => {
      estado.operador = selOp.value;
      guardar();
    });
    const umbral = el('input', 'campo-texto');
    umbral.type = 'number';
    umbral.step = 'any';
    umbral.value = r.umbral === null ? '' : String(r.umbral);
    umbral.setAttribute('aria-label', 'Umbral');
    umbral.addEventListener('change', () => {
      const n = Number(umbral.value);
      if (!Number.isFinite(n) || umbral.value === '') return void (umbral.value = String(estado.umbral ?? ''));
      estado.umbral = n;
      guardar();
    });

    const activa = el('input', 'casilla');
    activa.type = 'checkbox';
    activa.checked = r.activa;
    activa.addEventListener('change', () => {
      estado.activa = activa.checked;
      guardar();
    });
    const etiquetaActiva = el('label', 'regla-activa');
    etiquetaActiva.append(activa, el('span', undefined, 'Activa'));

    const borrar = el('button', 'btn btn-coral btn-mini', 'Borrar regla');
    borrar.type = 'button';
    borrar.addEventListener('click', () => void borrarReglaAlerta(r.id_regla).then(() => cargar(), aviso));

    caja.append(nombre, selForm, selCampo, selOp, umbral, etiquetaActiva, borrar);
    return caja;
  }

  function filaDestinatario(d: Destinatario): HTMLElement {
    const fila = el('tr');
    const estado = { email: d.email, activo: d.activo, por_correo: d.por_correo, por_push: d.por_push };
    const nombre = el('td');
    nombre.append(el('div', undefined, d.nombre || d.email), el('div', 'nota', d.email));
    fila.append(nombre);
    const cajas: Partial<Record<'activo' | 'por_correo' | 'por_push', HTMLInputElement>> = {};
    // «Correo» y «Push» solo cuentan si «Recibe alertas» está marcado: si no, se ven inactivas.
    const sincronizar = (): void => {
      for (const k of ['por_correo', 'por_push'] as const) {
        const c = cajas[k];
        if (!c) continue;
        c.disabled = !estado.activo;
        c.closest('td')?.classList.toggle('apagado', !estado.activo);
      }
    };
    for (const clave of ['activo', 'por_correo', 'por_push'] as const) {
      const td = el('td');
      td.style.textAlign = 'center';
      const c = el('input', 'casilla');
      c.type = 'checkbox';
      c.checked = estado[clave];
      cajas[clave] = c;
      c.addEventListener('change', () => {
        const valor = c.checked;
        estado[clave] = valor;
        sincronizar();
        c.disabled = true;
        guardarDestinatarioAlerta(estado)
          .catch((e: unknown) => {
            c.checked = !valor;
            estado[clave] = !valor;
            aviso(e);
          })
          .finally(() => {
            c.disabled = false;
            sincronizar();
          });
      });
      td.append(c);
      fila.append(td);
    }
    sincronizar();
    return fila;
  }

  void cargar();
}
