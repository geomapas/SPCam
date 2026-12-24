import { EmailClient } from '@azure/communication-email';
import { consultar } from '../data/sql';

/**
 * Envío de las alertas por correo (Azure Communication Services · Email).
 * Variables de la Function App: ACS_EMAIL_CONNECTION_STRING (cadena de conexión del recurso), ACS_EMAIL_REMITENTE (dirección
 * «DoNotReply@…azurecomm.net» del dominio enlazado) y, opcional, APP_URL (enlace a la web que aparece en el correo).
 * Si faltan las dos primeras, el correo está desactivado: las alertas se crean igual y no pasa nada más.
 * Solo se envía a los destinatarios con «Correo» marcado, una vez por alerta (correo_enviado_en), y solo alertas de las últimas
 * 24 h: así, al activar el correo no llega un aluvión de alertas antiguas.
 */
const fmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

export const correoActivo = (): boolean => Boolean(process.env['ACS_EMAIL_CONNECTION_STRING'] && process.env['ACS_EMAIL_REMITENTE']);

interface Pendiente {
  id: string;
  email: string;
  regla: string;
  operador: string;
  valor: number | null;
  umbral: number | null;
  detalle: string | null;
  nombre_punto: string | null;
  tecnico: string | null;
}

export async function enviarCorreosPendientes(log: (m: string) => void): Promise<number> {
  if (!correoActivo()) return 0;
  try {
    const filas = await consultar<Record<string, unknown>>(
      `SELECT TOP (50) CONVERT(nvarchar(36), a.id_alerta) AS id, a.email, r.nombre AS regla, r.operador, a.valor, a.umbral, a.detalle,
              g.nombre_punto, g.tecnico_email AS tecnico
         FROM dbo.alertas a
         JOIN dbo.alertas_destinatarios d ON d.email = a.email AND d.activo = 1 AND d.por_correo = 1
         JOIN dbo.alertas_reglas r ON r.id_regla = a.id_regla
         JOIN dbo.SPCMTREGIS g ON g.id_registro = a.id_registro AND g.eliminado_en IS NULL
        WHERE a.correo_enviado_en IS NULL AND a.descartada_en IS NULL AND a.creada_en > DATEADD(hour, -24, SYSUTCDATETIME())
        ORDER BY a.creada_en`,
    );
    if (filas.length === 0) return 0;
    const cliente = new EmailClient(process.env['ACS_EMAIL_CONNECTION_STRING'] as string);
    const remitente = process.env['ACS_EMAIL_REMITENTE'] as string;
    const url = process.env['APP_URL'];
    let enviados = 0;
    for (const f of filas) {
      const a: Pendiente = {
        id: String(f['id']).toLowerCase(),
        email: String(f['email']),
        regla: String(f['regla']),
        operador: f['operador'] === null ? '' : String(f['operador']),
        detalle: (f['detalle'] as string | null) ?? null,
        valor: f['valor'] === null ? null : Number(f['valor']),
        umbral: f['umbral'] === null ? null : Number(f['umbral']),
        nombre_punto: (f['nombre_punto'] as string | null) ?? null,
        tecnico: (f['tecnico'] as string | null) ?? null,
      };
      const valor = a.valor === null ? '' : fmt.format(a.valor);
      const umbral = a.umbral === null ? '' : `${a.operador} ${fmt.format(a.umbral)}`;
      const asunto = `SPCam · Alerta: ${a.regla}${a.nombre_punto ? ` en ${a.nombre_punto}` : ''}`;
      const lineas = [
        a.detalle ? `${a.regla}: ${a.detalle}` : `${a.regla}${valor ? `: ${valor}` : ''}${umbral ? ` (umbral ${umbral})` : ''}`,
        a.nombre_punto ? `Control: ${a.nombre_punto}` : '',
        a.tecnico ? `Técnico: ${a.tecnico}` : '',
        url ? `Ábrelo en SPCam: ${url}` : 'Ábrelo en SPCam: campana de alertas de la web o pestaña Fichas del móvil.',
      ].filter(Boolean);
      try {
        // beginSend devuelve en cuanto Azure acepta el mensaje; esperamos unos segundos a ver si lo entrega o lo rechaza.
        const poller = await cliente.beginSend({
          senderAddress: remitente,
          recipients: { to: [{ address: a.email }] },
          content: {
            subject: asunto,
            plainText: lineas.join('\n'),
            html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5">${lineas.map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join('')}</div>`,
          },
        });
        const final = await Promise.race([poller.pollUntilDone(), new Promise<null>((r) => setTimeout(() => r(null), 12_000))]);
        if (final === null) log(`Correo de alerta aceptado por Azure para ${a.email} (aún sin confirmar la entrega, id ${poller.getOperationState().result?.id ?? '?'})`);
        else if (final.status !== 'Succeeded') {
          log(`Azure NO ha entregado el correo de alerta a ${a.email}: ${final.status} ${final.error ? `${final.error.code} ${final.error.message}` : ''}`);
          continue; // sin marcar como enviado: se reintenta en el siguiente guardado
        }
        await consultar(`UPDATE dbo.alertas SET correo_enviado_en = SYSUTCDATETIME() WHERE id_alerta = CAST(@id AS uniqueidentifier)`, { id: a.id });
        enviados++;
      } catch (e) {
        log(`Correo de alerta no enviado a ${a.email} (${e instanceof Error ? e.message : String(e)})`); // se reintenta en el siguiente guardado
      }
    }
    if (enviados > 0) log(`Correos de alerta enviados: ${enviados}`);
    return enviados;
  } catch (e) {
    log(`No se pudieron enviar los correos de alerta (${e instanceof Error ? e.message : String(e)})`);
    return 0;
  }
}
