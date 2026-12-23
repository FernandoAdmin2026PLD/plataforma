// Avisos por correo con Cloudflare Email Service (binding send_email "EMAIL").
// Mientras la cuenta no tenga un dominio con Email Service, no hay binding y los avisos se omiten sin error.
import type { Env } from './types'

type Aviso = { asunto: string; texto: string; html?: string }

export function correosAdmin(env: Env) {
  return (env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim()).filter(Boolean)
}

export async function avisarAdmins(env: Env, aviso: Aviso) {
  if (!env.EMAIL || !env.CORREO_REMITENTE) return
  for (const to of correosAdmin(env)) {
    try {
      await env.EMAIL.send({
        from: { email: env.CORREO_REMITENTE, name: env.NOMBRE_INSTITUTO },
        to,
        subject: aviso.asunto,
        text: aviso.texto,
        ...(aviso.html ? { html: aviso.html } : {}),
      })
    } catch (e) {
      // Un destinatario no verificado no debe romper el flujo del alumno.
      console.error('No se pudo enviar el aviso a', to, e)
    }
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)

export function avisoPagoReportado(p: {
  origen: string; nombre: string; email: string; producto: string; monto: string; referencia: string; fecha: string
}): Aviso {
  const enlace = `${p.origen}/admin`
  const lineas = [
    `${p.nombre} (${p.email}) avisó que ya pagó.`,
    `Producto: ${p.producto}`,
    `Monto: ${p.monto} (IVA incluido)`,
    `Referencia: ${p.referencia}`,
    `Fecha de pago: ${p.fecha}`,
  ]
  return {
    asunto: `Pago por validar: ${p.producto} – ${p.nombre}`,
    texto: `${lineas.join('\n')}\n\nRevisa el depósito y valídalo en el panel: ${enlace}`,
    html:
      `<p>${esc(lineas[0])}</p><ul>${lineas.slice(1).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` +
      `<p><a href="${esc(enlace)}" style="background:#1D6FD8;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">Abrir el panel para validar</a></p>`,
  }
}
