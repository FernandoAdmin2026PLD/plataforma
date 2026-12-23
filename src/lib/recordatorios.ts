// Tarea programada (cron diario): recordatorio por correo a los inscritos en sesiones en vivo que empiezan en las próximas 36 horas.
import type { Env } from './types'
import { enviarCorreo, avisoRecordatorioSesion } from './correo'
import { fechaMx } from './pagina'

export async function enviarRecordatorios(env: Env, ahora = new Date()) {
  if (!env.EMAIL || !env.CORREO_REMITENTE || !env.SITIO_URL) return 0
  const desde = ahora.toISOString()
  const hasta = new Date(ahora.getTime() + 36 * 3600000).toISOString()
  const { results } = await env.DB.prepare(
    `SELECT u.id uid, u.nombre, u.email, p.id pid, p.slug, p.titulo, p.fecha_evento, p.enlace_transmision
     FROM inscripciones i JOIN usuarios u ON u.id = i.usuario_id JOIN productos p ON p.id = i.producto_id
     WHERE p.fecha_evento > ? AND p.fecha_evento <= ?
       AND NOT EXISTS (SELECT 1 FROM recordatorios r WHERE r.usuario_id = u.id AND r.producto_id = p.id AND r.tipo = 'sesion')`
  ).bind(desde, hasta).all<{ uid: number; nombre: string; email: string; pid: number; slug: string; titulo: string; fecha_evento: string; enlace_transmision: string }>()
  let enviados = 0
  for (const r of results) {
    const ok = await enviarCorreo(env, r.email, avisoRecordatorioSesion({
      nombre: r.nombre, curso: r.titulo, fecha: fechaMx(r.fecha_evento), enlace: r.enlace_transmision, aula: `${env.SITIO_URL}/aula/${r.slug}`,
    }))
    if (ok) {
      await env.DB.prepare("INSERT OR IGNORE INTO recordatorios (usuario_id, producto_id, tipo) VALUES (?, ?, 'sesion')").bind(r.uid, r.pid).run()
      enviados++
    }
  }
  return enviados
}
