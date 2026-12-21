import type { ResumenRegistro } from '@/data/api/lecturaApi';

/** Cuentas de un conjunto de controles (lo que se ve en Datos con los filtros puestos): sirven para el bloque «Resumen» y para el informe. */
export interface FilaTecnico {
  tecnico: string;
  total: number;
  borrador: number;
  completo: number;
  validado: number;
  fotos: number;
  /** Día (aaaa-mm-dd, hora local) con más actividad reciente: el último en que hizo un control. */
  ultimo: string;
  /** Días distintos en que hizo controles. */
  dias: number;
}
export interface FilaFormulario {
  formulario: string;
  total: number;
  validado: number;
}
export interface FilaDia {
  dia: string;
  total: number;
}
export interface Informe {
  total: number;
  borrador: number;
  completo: number;
  validado: number;
  fotos: number;
  /** Primer y último día con controles (aaaa-mm-dd); '' si no hay. */
  primero: string;
  ultimo: string;
  tecnicos: FilaTecnico[];
  formularios: FilaFormulario[];
  dias: FilaDia[];
}

/** Día en hora local (aaaa-mm-dd): un control hecho a las 00:30 cuenta en su día, no en el anterior por la hora UTC. */
export function diaLocal(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** aaaa-mm-dd → dd/mm/aaaa. */
export const diaCorto = (dia: string): string => (dia ? dia.split('-').reverse().join('/') : '—');

export function calcularInforme(lista: ResumenRegistro[]): Informe {
  const inf: Informe = { total: lista.length, borrador: 0, completo: 0, validado: 0, fotos: 0, primero: '', ultimo: '', tecnicos: [], formularios: [], dias: [] };
  const porTecnico = new Map<string, FilaTecnico & { diasSet: Set<string> }>();
  const porFormulario = new Map<string, FilaFormulario>();
  const porDia = new Map<string, number>();
  for (const r of lista) {
    const dia = diaLocal(r.fecha_hora);
    if (r.estado === 'BORRADOR') inf.borrador++;
    else if (r.estado === 'COMPLETO') inf.completo++;
    else inf.validado++;
    inf.fotos += r.fotos;
    if (!inf.primero || dia < inf.primero) inf.primero = dia;
    if (!inf.ultimo || dia > inf.ultimo) inf.ultimo = dia;

    const nombre = r.tecnico_nombre || r.tecnico_email;
    let t = porTecnico.get(r.tecnico_email);
    if (!t) {
      t = { tecnico: nombre, total: 0, borrador: 0, completo: 0, validado: 0, fotos: 0, ultimo: '', dias: 0, diasSet: new Set() };
      porTecnico.set(r.tecnico_email, t);
    }
    t.total++;
    if (r.estado === 'BORRADOR') t.borrador++;
    else if (r.estado === 'COMPLETO') t.completo++;
    else t.validado++;
    t.fotos += r.fotos;
    t.diasSet.add(dia);
    if (dia > t.ultimo) t.ultimo = dia;

    let f = porFormulario.get(r.id_formulario);
    if (!f) {
      f = { formulario: r.id_formulario, total: 0, validado: 0 };
      porFormulario.set(r.id_formulario, f);
    }
    f.total++;
    if (r.estado === 'VALIDADO') f.validado++;

    porDia.set(dia, (porDia.get(dia) ?? 0) + 1);
  }
  inf.tecnicos = [...porTecnico.values()]
    .map(({ diasSet, ...t }) => ({ ...t, dias: diasSet.size }))
    .sort((a, b) => b.total - a.total || a.tecnico.localeCompare(b.tecnico, 'es'));
  inf.formularios = [...porFormulario.values()].sort((a, b) => b.total - a.total || a.formulario.localeCompare(b.formulario, 'es'));
  inf.dias = [...porDia.entries()].map(([dia, total]) => ({ dia, total })).sort((a, b) => (a.dia < b.dia ? -1 : 1));
  return inf;
}
