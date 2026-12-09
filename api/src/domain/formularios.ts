import { consultar } from '../data/sql';

/** Formulario asignado a un técnico, con la definición de su última versión publicada. */
export interface FormularioAsignado {
  id_formulario: string;
  nombre: string;
  descripcion: string | null;
  version: number;
  publicada_en: string | null;
  definicion: unknown;
}

interface FilaFormulario {
  id_formulario: string;
  nombre: string;
  descripcion: string | null;
  version: number;
  publicada_en: Date | null;
  definicion_json: string;
}

/**
 * Formularios asignados al usuario (`SPCMTFOUSU`), activos y no eliminados, con la ÚLTIMA versión PUBLICADA
 * (la definición congelada que la app guarda para trabajar sin conexión).
 */
export async function formulariosAsignados(email: string): Promise<FormularioAsignado[]> {
  const filas = await consultar<FilaFormulario>(
    `SELECT f.id_formulario, f.nombre, f.descripcion, v.version, v.publicada_en, v.definicion_json
       FROM dbo.SPCMTFOUSU a
       JOIN dbo.SPCMTFORMU f ON f.id_formulario = a.id_formulario AND f.activo = 1 AND f.eliminado_en IS NULL
       JOIN dbo.SPCMTVERSI v ON v.id_formulario = f.id_formulario AND v.estado = N'PUBLICADA'
        AND v.version = (SELECT MAX(v2.version) FROM dbo.SPCMTVERSI v2
                          WHERE v2.id_formulario = f.id_formulario AND v2.estado = N'PUBLICADA')
      WHERE a.email = @email AND v.definicion_json IS NOT NULL
      ORDER BY f.nombre`,
    { email },
  );
  return filas.map((f) => ({
    id_formulario: f.id_formulario,
    nombre: f.nombre,
    descripcion: f.descripcion,
    version: f.version,
    publicada_en: f.publicada_en ? new Date(f.publicada_en).toISOString() : null,
    definicion: JSON.parse(f.definicion_json) as unknown,
  }));
}
