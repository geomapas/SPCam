import { iconoBaseDatos } from '@/ui/shared/iconos';
import { estadoVacio } from './vacio';

/** Pestaña «Base de datos»: tablas de controles con filtros y ordenación (por ahora vacía). */
export function montarVistaDatos(): HTMLElement {
  const vista = document.createElement('main');
  vista.className = 'g-vista';
  vista.innerHTML = `
    <div class="g-pagina">
      <div class="g-pagina-cab">
        <div>
          <h1 class="g-titulo">Base de datos</h1>
          <p class="nota">Consulta, filtra y ordena los datos de los controles.</p>
        </div>
      </div>
      <div class="g-tarjeta g-tarjeta-vacia"></div>
    </div>`;
  vista.querySelector('.g-tarjeta')!.append(
    estadoVacio({
      icono: iconoBaseDatos(28),
      titulo: 'Sin datos todavía',
      texto: 'Los controles aparecerán aquí en forma de tabla cuando se conecte la nube.',
    }),
  );
  document.body.append(vista);
  return vista;
}
