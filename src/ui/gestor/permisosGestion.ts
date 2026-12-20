import { leerRolesYPermisos, fijarPermisoRol, type RolesYPermisos } from '@/data/api/rolesApi';
import { CATALOGO_PERMISOS } from '@/domain/permisos';
import { mostrarAviso } from '@/ui/shared/aviso';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/** Sin acentos y en minúsculas, para buscar. */
const plano = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * «Permisos por rol» (solo superusuario): una fila por función y una columna por rol, con una casilla para dar o quitar el permiso.
 * Cada casilla se guarda al marcarla. Los cambios se aplican a cada usuario la próxima vez que abra la app o inicie sesión.
 */
export function montarPermisosGestion(contenedor: HTMLElement): void {
  const tarjeta = el('div', 'datos-tarjeta');
  const barra = el('div', 'datos-barra');
  const buscador = el('input', 'campo-texto');
  buscador.type = 'search';
  buscador.placeholder = 'Buscar una función';
  buscador.setAttribute('aria-label', 'Buscar una función');
  barra.append(buscador);
  const nota = el('p', 'nota', 'Marca lo que puede hacer cada rol. Cada casilla se guarda al momento y se aplica a cada usuario cuando vuelva a abrir la app. «Solo superusuario» no se puede dar a ningún rol.');
  const cuerpoTabla = el('div', 'datos-tabla-marco');
  tarjeta.append(barra, nota, cuerpoTabla);
  contenedor.append(tarjeta);
  cuerpoTabla.append(el('p', 'nota', 'Cargando…'));

  let datos: RolesYPermisos | null = null;
  const cerradas = new Set<string>();

  function pintar(): void {
    if (!datos) return;
    const ORDEN = ['tecnico', 'colaborador', 'gestor'];
    const d: RolesYPermisos = { ...datos, roles: [...datos.roles].sort((x, y) => ORDEN.indexOf(x.codigo) - ORDEN.indexOf(y.codigo)) };
    const q = plano(buscador.value.trim());
    cuerpoTabla.replaceChildren();
    const tabla = el('table', 'datos-tabla');
    const cab = el('tr');
    const th0 = el('th', undefined, 'Función');
    th0.scope = 'col';
    cab.append(th0);
    for (const r of d.roles) {
      const th = el('th', undefined, r.nombre);
      th.scope = 'col';
      th.style.textAlign = 'center';
      cab.append(th);
    }
    const thead = el('thead');
    thead.append(cab);
    const cuerpo = el('tbody');
    let seccion = '';
    let hayFilas = false;
    for (const p of CATALOGO_PERMISOS) {
      if (q && !plano(`${p.nombre} ${p.descripcion}`).includes(q)) continue;
      hayFilas = true;
      if (p.seccion !== seccion) {
        seccion = p.seccion;
        const sec = seccion;
        const trS = el('tr');
        const tdS = el('td');
        tdS.colSpan = d.roles.length + 1;
        const bS = el('button', 'btn btn-suave btn-mini', `${cerradas.has(sec) && !q ? '▸' : '▾'} ${sec.replace(/ \(.*\)$/, '')}`);
        bS.type = 'button';
        bS.addEventListener('click', () => {
          if (cerradas.has(sec)) cerradas.delete(sec);
          else cerradas.add(sec);
          pintar();
        });
        tdS.append(bS);
        trS.append(tdS);
        cuerpo.append(trS);
      }
      if (cerradas.has(p.seccion) && !q) continue;
      const tr = el('tr');
      const td0 = el('td');
      td0.style.whiteSpace = 'normal';
      td0.append(el('div', undefined, p.nombre), el('div', 'nota', p.descripcion));
      tr.append(td0);
      for (const r of d.roles) {
        const td = el('td');
        td.style.textAlign = 'center';
        if (p.soloSuperusuario) {
          td.append(el('span', 'nota', 'Solo superusuario'));
        } else {
          const c = el('input', 'casilla');
          c.type = 'checkbox';
          c.checked = (d.concedidos[r.codigo] ?? []).includes(p.codigo);
          c.setAttribute('aria-label', `${p.nombre}: ${r.nombre}`);
          c.addEventListener('change', () => {
            const valor = c.checked;
            c.disabled = true;
            fijarPermisoRol(r.codigo, p.codigo, valor)
              .then(() => {
                const lista = (datos!.concedidos[r.codigo] ??= []);
                const i = lista.indexOf(p.codigo);
                if (valor && i < 0) lista.push(p.codigo);
                if (!valor && i >= 0) lista.splice(i, 1);
              })
              .catch((e: unknown) => {
                c.checked = !valor;
                mostrarAviso(e instanceof Error && e.message ? 'No se pudo guardar el cambio.' : 'No se pudo guardar el cambio.', 'error');
              })
              .finally(() => (c.disabled = false));
          });
          td.append(c);
        }
        tr.append(td);
      }
      cuerpo.append(tr);
    }
    if (!hayFilas) {
      cuerpoTabla.append(el('p', 'nota', 'Ninguna función coincide con la búsqueda.'));
      return;
    }
    tabla.append(thead, cuerpo);
    cuerpoTabla.append(tabla);
  }

  buscador.addEventListener('input', pintar);
  leerRolesYPermisos()
    .then((r) => {
      datos = r;
      pintar();
    })
    .catch(() => {
      cuerpoTabla.replaceChildren(el('p', 'nota', 'No se pudieron cargar los permisos. Comprueba la conexión e inténtalo de nuevo.'));
    });
}
