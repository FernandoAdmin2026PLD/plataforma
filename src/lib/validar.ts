// Validación de un pago pendiente: activa el curso o pasa la DC-3 a "por emitir".
// La usan el panel (validación manual de SPEI) y el webhook de Mercado Pago.

export async function validarPago(db: D1Database, id: number, extra: { mp_pago_id?: string; meses?: number | null; metodo?: 'spei' | 'tarjeta' } = {}) {
  const pago = await db.prepare("SELECT id, usuario_id, producto_id, concepto FROM pagos WHERE id = ? AND estatus = 'pendiente'")
    .bind(id).first<{ id: number; usuario_id: number; producto_id: number; concepto: string }>()
  if (!pago) return false
  const ahora = new Date().toISOString()
  const actualizar = db.prepare(
    "UPDATE pagos SET estatus = 'validado', validado_en = ?, metodo = COALESCE(?, metodo), mp_pago_id = COALESCE(?, mp_pago_id), meses = COALESCE(?, meses) WHERE id = ? AND estatus = 'pendiente'"
  ).bind(ahora, extra.metodo ?? null, extra.mp_pago_id ?? null, extra.meses ?? null, id)
  const segundo = pago.concepto === 'dc3'
    ? db.prepare("UPDATE dc3_solicitudes SET estatus = 'pagada' WHERE pago_id = ? AND estatus = 'por_pagar'").bind(id)
    : db.prepare('INSERT OR IGNORE INTO inscripciones (usuario_id, producto_id, pago_id) VALUES (?, ?, ?)').bind(pago.usuario_id, pago.producto_id, pago.id)
  await db.batch([actualizar, segundo])
  return true
}
