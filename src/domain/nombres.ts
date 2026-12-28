/**
 * Nombres de puntos, fotos y recorridos (esquema definitivo):
 *   punto     AAAAMMDDHHMM + nº de técnico (3 cifras) + código del formulario   → 202612181340001LAN
 *   foto      nombre del punto + «_» + nº de foto dentro de la ficha            → 202612181340001LAN_2
 *   recorrido AAAAMMDD + nº de técnico + código de la campaña                   → 20261218001LAN
 * La fecha es la local del dispositivo. El código del formulario sale de `codigo_corto` de su definición o, si no lo tiene,
 * de las tres primeras letras de su id (LANGOSTA_2026 → LAN).
 */

const dos = (n: number): string => String(n).padStart(2, '0');

/** Nº de técnico de 3 cifras; «000» si el usuario aún no tiene. */
export function numeroTecnico(codigo: string | null | undefined): string {
  const c = (codigo ?? '').replace(/\D/g, '');
  return c ? c.slice(-3).padStart(3, '0') : '000';
}

/** Código de 3 letras de un formulario. */
export function codigoFormulario(def: { id_formulario: string; codigo_corto?: string | null }): string {
  const propio = (def.codigo_corto ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (propio) return propio.slice(0, 3);
  const letras = def.id_formulario.replace(/[^A-Za-z]/g, '').toUpperCase();
  return (letras || def.id_formulario.replace(/[^A-Za-z0-9]/g, '').toUpperCase()).slice(0, 3).padEnd(3, 'X');
}

const fechaMinuto = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}${dos(d.getHours())}${dos(d.getMinutes())}`;
};

/** Nombre del punto. Si ya existe uno igual (mismo minuto), pasa al minuto siguiente hasta que sea único. */
export function nombrePuntoNuevo(creado: number, tecnico: string | null | undefined, codigoForm: string, existentes: ReadonlySet<string>): string {
  const sufijo = `${numeroTecnico(tecnico)}${codigoForm}`;
  let t = creado;
  for (let i = 0; i < 1500; i++, t += 60_000) {
    const n = `${fechaMinuto(t)}${sufijo}`;
    if (!existentes.has(n)) return n;
  }
  return `${fechaMinuto(creado)}${sufijo}`;
}

export const nombreFoto = (punto: string, numero: number): string => `${punto}_${numero}`;

/** Nombre del recorrido del día. */
export function nombreTrackDia(inicio: number, tecnico: string | null | undefined, codigoCampana: string): string {
  return `${fechaMinuto(inicio).slice(0, 8)}${numeroTecnico(tecnico)}${codigoCampana}`;
}

/** Nombres de archivo seguros (sin caracteres que el sistema de archivos rechace). */
export const nombreArchivoSeguro = (n: string): string => n.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '') || 'foto';

/**
 * Nombres de las fotos de una ficha, en el orden dado: `<punto>_<nº>`. Las que no tienen número (antiguas) siguen la
 * numeración a partir de la mayor, sin repetir ninguna.
 */
export function nombresFotos(punto: string, numeros: Array<number | null | undefined>): string[] {
  let siguiente = numeros.reduce<number>((m, n) => Math.max(m, n ?? 0), 0);
  return numeros.map((n) => nombreFoto(punto, n ?? ++siguiente));
}
