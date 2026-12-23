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

// Correo a un alumno. Sin binding o remitente configurado, no hace nada y devuelve false.
export async function enviarCorreo(env: Env, to: string, aviso: Aviso) {
  if (!env.EMAIL || !env.CORREO_REMITENTE) return false
  try {
    await env.EMAIL.send({ from: { email: env.CORREO_REMITENTE, name: env.NOMBRE_INSTITUTO }, to, subject: aviso.asunto, text: aviso.texto, ...(aviso.html ? { html: aviso.html } : {}) })
    return true
  } catch (e) {
    console.error('No se pudo enviar el correo a', to, e)
    return false
  }
}

export function avisoRecordatorioSesion(p: { nombre: string; curso: string; fecha: string; enlace: string; aula: string }): Aviso {
  const lineas = [
    `Hola, ${p.nombre}:`,
    `Te recordamos tu sesión en vivo de "${p.curso}": ${p.fecha} (hora del centro de México).`,
    p.enlace ? `Liga de la transmisión: ${p.enlace}` : 'La liga de la transmisión estará en tu aula antes del evento.',
    `Tu aula: ${p.aula}`,
  ]
  return {
    asunto: `Mañana: ${p.curso}`,
    texto: lineas.join('\n'),
    html: `<p>${lineas.map(esc).join('</p><p>')}</p><p><a href="${esc(p.aula)}" style="display:inline-block;background:#1D6FD8;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Ir a mi aula</a></p>`,
  }
}

export function avisoRestablecer(p: { nombre: string; enlace: string; instituto: string }): Aviso {
  const lineas = [
    `Hola, ${p.nombre}:`,
    `Recibimos una solicitud para crear una contraseña nueva en tu cuenta de ${p.instituto}. La liga vale 1 hora y solo funciona una vez:`,
    p.enlace,
    'Si no lo pediste tú, ignora este correo: tu contraseña no cambia.',
  ]
  return {
    asunto: `Crea tu contraseña nueva en ${p.instituto}`,
    texto: lineas.join('\n\n'),
    html: `<p>${esc(lineas[0])}</p><p>${esc(lineas[1])}</p><p><a href="${esc(p.enlace)}" style="display:inline-block;background:#1D6FD8;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Crear contraseña nueva</a></p><p style="color:#5B6676">${esc(lineas[3])}</p>`,
  }
}
