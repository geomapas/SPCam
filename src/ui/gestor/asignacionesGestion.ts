import { cargarAsignaciones, fijarAsignacionNube, type TablaAsignaciones } from '@/data/api/asignacionesApi';
import { mostrarAviso } from '@/ui/shared/aviso';

/**
 * «Formularios y técnicos»: tabla técnicos (filas) × formularios (columnas) con una casilla en cada cruce.
 * Cada casilla se guarda al momento; si falla, vuelve a su valor anterior y se avisa.
 * Quitar un formulario NO borra las fichas ya hechas: solo impide crear fichas nuevas con él.
 */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const TEXTO_ROL: Record<string, string> = { tecnico: 'Técnico', colaborador: 'Colaborador', gestor: 'Gestor' };

export function montarAsignacionesGestion(contenedor: HTMLElement): void {
  const tarjeta = el('div', 'datos-tarjeta');
  const barra = el('div', 'datos-barra');
  const nota = el('span', 'nota datos-contador');
  barra.append(nota);
  const marco = el('div', 'datos-tabla-marco');
  tarjeta.append(barra, marco);
  contenedor.append(el('p', 'nota', 'Marca qué formularios tiene cada persona (técnicos, colaboradores y gestores). Los cambios se guardan al momento. Quitar un formulario no borra las fichas ya hechas: solo impide crear fichas nuevas.'), tarjeta);

  async function cargar(): Promise<void> {
    marco.replaceChildren(el('p', 'nota', 'Cargando…'));
    try {
      pintar(await cargarAsignaciones());
    } catch (e) {
      marco.replaceChildren(el('p', 'nota', e instanceof Error ? e.message : String(e)));
    }
  }

  function pintar(t: TablaAsignaciones): void {
    nota.textContent = `${t.usuarios.length} usuario${t.usuarios.length === 1 ? '' : 's'} · ${t.formularios.length} formulario${t.formularios.length === 1 ? '' : 's'}`;
    if (t.usuarios.length === 0 || t.formularios.length === 0) {
      marco.replaceChildren(el('p', 'nota', t.usuarios.length === 0 ? 'No hay usuarios activos. Créalos en «Usuarios y roles».' : 'No hay formularios activos.'));
      return;
    }
    const asignado = new Set(t.asignaciones.map((a) => `${a.id_formulario}\u0000${a.email.toLowerCase()}`));
    const tabla = el('table', 'datos-tabla');
    const cab = el('tr');
    cab.append(el('th', undefined, 'Usuario'));
    for (const f of t.formularios) {
      const th = el('th', undefined, f.nombre);
      th.title = f.id_formulario;
      th.style.textAlign = 'center'; // alineado con las casillas de su columna
      cab.append(th);
    }
    const cabeza = el('thead');
    cabeza.append(cab);
    const cuerpo = el('tbody');
    for (const u of t.usuarios) {
      const fila = el('tr');
      const nombre = el('td');
      nombre.append(el('div', undefined, u.nombre || u.email), el('div', 'nota', `${u.email} · ${TEXTO_ROL[u.rol] ?? u.rol}`));
      fila.append(nombre);
      for (const f of t.formularios) {
        const td = el('td');
        td.style.textAlign = 'center';
        const c = el('input', 'casilla');
        c.type = 'checkbox';
        c.checked = asignado.has(`${f.id_formulario}\u0000${u.email.toLowerCase()}`);
        c.setAttribute('aria-label', `${f.nombre} para ${u.nombre || u.email}`);
        c.addEventListener('change', () => {
          const valor = c.checked;
          c.disabled = true;
          fijarAsignacionNube(f.id_formulario, u.email, valor)
            .catch((e: unknown) => {
              c.checked = !valor;
              mostrarAviso(e instanceof Error ? e.message : 'No se pudo guardar el cambio.', 'error');
            })
            .finally(() => {
              c.disabled = false;
            });
        });
        td.append(c);
        fila.append(td);
      }
      cuerpo.append(fila);
    }
    tabla.append(cabeza, cuerpo);
    marco.replaceChildren(tabla);
  }

  void cargar();
}
