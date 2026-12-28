import { archivoFoto, detalleRegistro } from '@/data/api/lecturaApi';
import { registrosApi } from '@/data/api/registrosApi';
import { registroDesdeNube } from '@/domain/formularios/desdeNube';
import { GestorFormularios, type AlmacenFormularios, type DestinoRegistros } from '@/domain/formularios/gestor';
import { indexar } from '@/domain/formularios/motor';
import type { FormularioLocal, FotoLocal, RegistroLocal } from '@/domain/formularios/tipos';
import { mostrarAviso } from '@/ui/shared/aviso';
import type { MapaApp } from '@/ui/shared/mapa';
import { montarDibujoArea } from '@/ui/tecnico/dibujarArea';
import { montarEditorFicha, type ModoWeb } from '@/ui/tecnico/editorFicha';

/** Almacén de una sola ficha, en memoria: la web edita sobre lo que hay en la nube y no guarda nada en el navegador. */
class AlmacenMemoria implements AlmacenFormularios {
  formulario: FormularioLocal | null = null;
  registro: RegistroLocal | null = null;
  fotos: FotoLocal[] = [];
  async listarFormularios(): Promise<FormularioLocal[]> {
    return this.formulario ? [this.formulario] : [];
  }
  async guardarDescarga(): Promise<void> {}
  async listarRegistros(): Promise<RegistroLocal[]> {
    return this.registro ? [this.registro] : [];
  }
  async leerRegistro(id: string): Promise<RegistroLocal | undefined> {
    return this.registro?.id === id ? this.registro : undefined;
  }
  async guardarRegistro(r: RegistroLocal): Promise<void> {
    this.registro = r;
  }
  async borrarRegistro(): Promise<void> {}
  async listarBorrados(): Promise<string[]> {
    return [];
  }
  async quitarBorrado(): Promise<void> {}
  async listarFotos(): Promise<FotoLocal[]> {
    return this.fotos;
  }
  async guardarFoto(f: FotoLocal): Promise<void> {
    this.fotos.push(f);
  }
  async borrarFotos(ids: string[]): Promise<void> {
    this.fotos = this.fotos.filter((f) => !ids.includes(f.id));
  }
  async base64DeFoto(): Promise<string> {
    return ''; // las fotos de la nube no se vuelven a subir (ver `enviar` más abajo)
  }
}

/**
 * Edición de una ficha desde la web del gestor, con el mismo formulario que usa el técnico. Se carga de la nube, se edita en
 * memoria y «Guardar cambios» la envía de nuevo (PUT, el servidor actualiza lo existente). Las fotos solo se pueden quitar:
 * las que se conservan no se vuelven a subir. Una ficha validada sigue validada.
 */
export function montarEdicionFicha(app: MapaApp): { editar(id: string): Promise<void> } {
  const almacen = new AlmacenMemoria();
  let estadoOriginal = 'COMPLETO';
  let fotosEnNube = new Set<string>();

  const destino: DestinoRegistros = {
    disponible: true,
    async borrar() {},
    async enviar(id, cuerpo) {
      await registrosApi.enviar(id, {
        ...cuerpo,
        origen: 'web', // solo las ediciones desde la web quedan en el histórico
        estado: estadoOriginal === 'VALIDADO' ? 'VALIDADO' : cuerpo.estado,
        // las fotos que ya están en la nube viajan solo con sus datos (sin el archivo); las quitadas no viajan y se borran
        fotos: cuerpo.fotos.map((f) => {
          if (!fotosEnNube.has(f.id)) return f;
          const { datos_base64: _omitido, ...sin } = f;
          return sin as unknown as (typeof cuerpo.fotos)[number];
        }),
      });
    },
  };
  const gestor = new GestorFormularios(almacen, { disponible: false, descargar: async () => [] }, destino);
  const web: ModoWeb = {
    tecnico: '',
    async guardar() {
      const res = await gestor.enviarPendientes({ forzar: true });
      if (res.enviadas < 1) throw new Error(res.sinConexion ? 'Sin conexión con el servidor. Inténtalo de nuevo.' : 'El servidor no aceptó los cambios.');
      mostrarAviso('Cambios guardados.');
      window.dispatchEvent(new CustomEvent('spcam:registros-cambiados'));
    },
  };
  const editor = montarEditorFicha({ gestor, web, dibujo: montarDibujoArea({ mapa: app.map, suspenderConsulta: (s) => app.suspenderConsulta(s) }) });

  let ocupado = false;
  return {
    async editar(id: string): Promise<void> {
      if (ocupado) return;
      ocupado = true;
      try {
        mostrarAviso('Abriendo la ficha…');
        const d = await detalleRegistro(id);
        if (!d.definicion) throw new Error('La versión del formulario de esta ficha ya no está disponible.');
        const registro = registroDesdeNube({ ...d.registro, id }, d.respuestas, d.definicion);
        const ind = indexar(d.definicion);
        // Fotos de la nube: se muestran con su miniatura real; se asocian a la fila (número → uid) igual que en el móvil
        const fotos: FotoLocal[] = [];
        const pendientes = d.fotos.filter((f) => f.pregunta);
        for (let i = 0; i < pendientes.length; i += 3) {
          await Promise.all(
            pendientes.slice(i, i + 3).map(async (f) => {
              const blob = await archivoFoto(id, f.id).catch(() => new Blob([], { type: 'image/jpeg' }));
              const bloque = ind.preguntas.get(f.pregunta as string)?.bloque;
              const filaUid = f.fila !== null && bloque ? (registro.filas[bloque.codigo]?.[f.fila - 1]?.uid ?? null) : null;
              fotos.push({
                id: f.id,
                registro: id,
                pregunta: f.pregunta as string,
                filaUid,
                fecha_hora: f.fecha_hora ? Date.parse(f.fecha_hora) : Date.now(),
                lat: f.lat,
                lon: f.lon,
                azimut: f.orientacion_grados,
                numero: f.numero,
                blob,
              });
            }),
          );
        }
        fotos.sort((a, b) => a.fecha_hora - b.fecha_hora);
        estadoOriginal = d.registro.estado;
        fotosEnNube = new Set(fotos.map((f) => f.id));
        web.tecnico = d.registro.tecnico_email;
        almacen.formulario = {
          clave: `${d.definicion.id_formulario}@${d.definicion.version}`,
          id_formulario: d.definicion.id_formulario,
          version: d.definicion.version,
          nombre: d.definicion.nombre,
          descripcion: null,
          publicada_en: null,
          definicion: d.definicion,
          descargado_en: Date.now(),
          asignado: false,
        };
        almacen.registro = registro;
        almacen.fotos = fotos;
        editor.abrir(registro, almacen.formulario);
      } catch (e) {
        mostrarAviso(e instanceof Error ? e.message : 'No se pudo abrir la ficha.', 'error');
      } finally {
        ocupado = false;
      }
    },
  };
}
