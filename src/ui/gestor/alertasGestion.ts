import {
  borrarReglaAlerta,
  cargarConfigAlertas,
  guardarDestinatarioAlerta,
  guardarReglaAlerta,
  type CondicionRegla,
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
const OPERADORES: Array<[CondicionRegla['operador'], string]> = [
  ['>', 'es mayor que'],
  ['>=', 'es mayor o igual que'],
  ['<', 'es menor que'],
  ['<=', 'es menor o igual que'],
  ['=', 'es igual a'],
];
const MAX_CONDICIONES = 6;
const aviso = (e: unknown): void => mostrarAviso(e instanceof Error ? e.message : 'No se pudo guardar el cambio.', 'error');

/**
 * Admin → «Alertas»: reglas (nombre, formulario y una o varias condiciones sobre la densidad de la fila y la especie, unidas por
 * «Y» u «O») y quién las recibe (solo gestores; correo / push).
 */
export function montarAlertasGestion(contenedor: HTMLElement): void {
  const reglasCaja = el('div', 'datos-tarjeta');
  const destCaja = el('div', 'datos-tarjeta');
  contenedor.append(
    el('p', 'nota', 'Cuando un técnico completa una ficha que cumple una regla (en alguna de sus filas de especie), se crea una alerta para cada destinatario activo. Con varias condiciones, «Y» exige que se cumplan todas en la misma fila y «O» que se cumpla alguna. Los cambios se guardan al momento.'),
    el('h2', 'etiqueta-sec', 'Reglas'),
    reglasCaja,
    el('h2', 'etiqueta-sec', 'Quién recibe las alertas (solo gestores)'),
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
      const f = c.formularios.find((x) => x.densidad);
      if (!f) return mostrarAviso('Ningún formulario tiene densidad por fila para vigilar.', 'error');
      const base: Regla = {
        id_regla: null,
        nombre: 'Nueva regla',
        id_formulario: f.id_formulario,
        combinador: 'Y',
        condiciones: [{ campo: 'densidad', operador: '>', valor_numero: 20, valor_texto: null }],
        activa: false,
      };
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
    const estado: Regla = { ...r, condiciones: r.condiciones.map((x) => ({ ...x })) };
    const guardar = (): void => {
      void guardarReglaAlerta(estado).catch(aviso);
    };
    const form = (): ConfigAlertas['formularios'][number] | undefined => c.formularios.find((x) => x.id_formulario === estado.id_formulario);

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
    selForm.setAttribute('aria-label', 'Ficha');
    for (const f of c.formularios.filter((x) => x.densidad || x.especies.length > 0)) selForm.append(new Option(f.nombre, f.id_formulario));
    selForm.value = r.id_formulario;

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
    borrar.addEventListener('click', () => void borrarReglaAlerta(r.id_regla as number).then(() => cargar(), aviso));

    const conds = el('div', 'regla-conds');
    const pintarCondiciones = (): void => {
      conds.replaceChildren();
      const f = form();
      estado.condiciones.forEach((k, i) => {
        if (i > 0) {
          // «Y» / «O»: es una sola para toda la regla, así que se cambia en todas a la vez
          const comb = el('select', 'campo-texto regla-comb');
          comb.setAttribute('aria-label', 'Unir condiciones con');
          comb.append(new Option('Y (se cumplen todas)', 'Y'), new Option('O (basta una)', 'O'));
          comb.value = estado.combinador;
          comb.addEventListener('change', () => {
            estado.combinador = comb.value === 'O' ? 'O' : 'Y';
            guardar();
            pintarCondiciones();
          });
          conds.append(comb);
        }
        const fila = el('div', 'regla-cond');
        const campo = el('select', 'campo-texto');
        campo.setAttribute('aria-label', 'Campo');
        if (f?.densidad) campo.append(new Option('Densidad (de esta fila)', 'densidad'));
        if (f && f.especies.length > 0) campo.append(new Option('Especie', 'especie'));
        campo.value = k.campo;
        const op = el('select', 'campo-texto');
        op.setAttribute('aria-label', 'Condición');
        const ops = k.campo === 'especie' ? OPERADORES.filter(([v]) => v === '=') : OPERADORES;
        for (const [v, t] of ops) op.append(new Option(t, v));
        op.value = k.operador;
        op.disabled = ops.length === 1;
        let valor: HTMLElement;
        if (k.campo === 'especie') {
          const sel = el('select', 'campo-texto');
          sel.setAttribute('aria-label', 'Especie');
          for (const e of f?.especies ?? []) sel.append(new Option(e.etiqueta, e.codigo));
          sel.value = k.valor_texto ?? '';
          sel.addEventListener('change', () => {
            k.valor_texto = sel.value;
            guardar();
          });
          valor = sel;
        } else {
          const num = el('input', 'campo-texto');
          num.type = 'number';
          num.step = 'any';
          num.placeholder = 'ind/m²';
          num.value = k.valor_numero === null ? '' : String(k.valor_numero);
          num.setAttribute('aria-label', 'Valor');
          num.addEventListener('change', () => {
            const n = Number(num.value);
            if (!Number.isFinite(n) || num.value === '') return void (num.value = String(k.valor_numero ?? ''));
            k.valor_numero = n;
            guardar();
          });
          valor = num;
        }
        campo.addEventListener('change', () => {
          if (campo.value === 'especie') Object.assign(k, { campo: 'especie', operador: '=', valor_numero: null, valor_texto: f?.especies[0]?.codigo ?? null });
          else Object.assign(k, { campo: 'densidad', operador: '>', valor_numero: 20, valor_texto: null });
          guardar();
          pintarCondiciones();
        });
        op.addEventListener('change', () => {
          k.operador = op.value as CondicionRegla['operador'];
          guardar();
        });
        fila.append(campo, op, valor);
        if (estado.condiciones.length > 1) {
          const quitar = el('button', 'btn btn-suave btn-mini', 'Quitar');
          quitar.type = 'button';
          quitar.addEventListener('click', () => {
            estado.condiciones.splice(i, 1);
            guardar();
            pintarCondiciones();
          });
          fila.append(quitar);
        }
        conds.append(fila);
      });
      if (estado.condiciones.length < MAX_CONDICIONES) {
        const mas = el('button', 'btn btn-suave btn-mini', 'Añadir condición');
        mas.type = 'button';
        mas.addEventListener('click', () => {
          const f2 = form();
          const usada = new Set(estado.condiciones.map((x) => x.campo));
          const nuevo: CondicionRegla =
            f2 && f2.especies.length > 0 && (usada.has('densidad') || !f2.densidad)
              ? { campo: 'especie', operador: '=', valor_numero: null, valor_texto: f2.especies[0]!.codigo }
              : { campo: 'densidad', operador: '>', valor_numero: 20, valor_texto: null };
          estado.condiciones.push(nuevo);
          guardar();
          pintarCondiciones();
        });
        conds.append(mas);
      }
    };
    pintarCondiciones();

    selForm.addEventListener('change', () => {
      estado.id_formulario = selForm.value;
      const f = form();
      // Las condiciones que el nuevo formulario no admite se sustituyen por una de densidad o de especie
      estado.condiciones = estado.condiciones.filter((k) => (k.campo === 'densidad' ? f?.densidad : f?.especies.some((e) => e.codigo === k.valor_texto)));
      if (estado.condiciones.length === 0) {
        estado.condiciones = f?.densidad
          ? [{ campo: 'densidad', operador: '>', valor_numero: 20, valor_texto: null }]
          : [{ campo: 'especie', operador: '=', valor_numero: null, valor_texto: f?.especies[0]?.codigo ?? null }];
      }
      guardar();
      pintarCondiciones();
    });

    const cab = el('div', 'regla-cab');
    cab.append(nombre, selForm, etiquetaActiva, borrar);
    caja.append(cab, conds);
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
