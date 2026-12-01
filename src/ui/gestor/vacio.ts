/** Estado vacío: icono, título y una línea de explicación. Se usa donde aún no hay datos o función. */
export function estadoVacio(opts: { icono: string; titulo: string; texto: string }): HTMLElement {
  const el = document.createElement('div');
  el.className = 'g-vacio';
  el.innerHTML = `<div class="g-vacio-icono">${opts.icono}</div><div class="g-vacio-titulo"></div><p class="nota"></p>`;
  el.querySelector('.g-vacio-titulo')!.textContent = opts.titulo;
  el.querySelector('.nota')!.textContent = opts.texto;
  return el;
}
