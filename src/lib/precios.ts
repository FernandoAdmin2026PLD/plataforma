// Precios por fecha (preventa) y cupones de descuento. Montos en centavos, antes de IVA.

// Fecha de hoy en el centro de México (UTC-6, sin horario de verano), AAAA-MM-DD.
export const hoyMx = (ahora = new Date()) => new Date(ahora.getTime() - 6 * 3600000).toISOString().slice(0, 10)

export type PrecioVigente = {
  precio_cent: number   // lo que se cobra hoy
  regular_cent: number  // precio regular (productos.precio_cent)
  hasta: string | null  // último día del precio de hoy, si es de preventa
  siguiente: { precio_cent: number; desde: string } | null // próximo cambio de precio
}

export async function precioVigente(db: D1Database, producto: { id: number; precio_cent: number }, hoy = hoyMx()): Promise<PrecioVigente> {
  const { results } = await db.prepare('SELECT precio_cent, hasta FROM precios_fecha WHERE producto_id = ? AND hasta >= ? ORDER BY hasta')
    .bind(producto.id, hoy).all<{ precio_cent: number; hasta: string }>()
  const actual = results[0]
  if (!actual) return { precio_cent: producto.precio_cent, regular_cent: producto.precio_cent, hasta: null, siguiente: null }
  const sig = results[1]
  const diaSiguiente = (f: string) => new Date(Date.parse(`${f}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
  return {
    precio_cent: actual.precio_cent,
    regular_cent: producto.precio_cent,
    hasta: actual.hasta,
    siguiente: { precio_cent: sig ? sig.precio_cent : producto.precio_cent, desde: diaSiguiente(actual.hasta) },
  }
}

// Precios vigentes de varios productos de una vez (catálogo).
export async function preciosVigentes(db: D1Database, ids: number[], hoy = hoyMx()) {
  const mapa = new Map<number, number>()
  if (!ids.length) return mapa
  const { results } = await db.prepare(
    `SELECT producto_id, precio_cent FROM precios_fecha pf
     WHERE hasta >= ? AND producto_id IN (${ids.map(() => '?').join(',')})
       AND hasta = (SELECT MIN(hasta) FROM precios_fecha x WHERE x.producto_id = pf.producto_id AND x.hasta >= ?)`
  ).bind(hoy, ...ids, hoy).all<{ producto_id: number; precio_cent: number }>()
  results.forEach((r) => mapa.set(r.producto_id, r.precio_cent))
  return mapa
}

export type Cupon = { id: number; codigo: string; tipo: 'porcentaje' | 'monto'; valor: number; producto_id: number | null; vigente_hasta: string | null; usos_max: number | null; activo: number }

export const normalizarCodigo = (c: string) => c.trim().toUpperCase().replace(/\s+/g, '').slice(0, 30)

// Valida un cupón para un producto y calcula el descuento sobre el precio base (antes de IVA).
export async function aplicarCupon(db: D1Database, codigo: string, productoId: number, base: number, hoy = hoyMx()):
  Promise<{ ok: true; cupon: Cupon; descuento: number } | { ok: false; error: string }> {
  const cod = normalizarCodigo(codigo)
  if (!cod) return { ok: false, error: 'Escribe un código.' }
  const cupon = await db.prepare('SELECT id, codigo, tipo, valor, producto_id, vigente_hasta, usos_max, activo FROM cupones WHERE codigo = ?').bind(cod).first<Cupon>()
  if (!cupon || !cupon.activo) return { ok: false, error: 'Ese código no es válido.' }
  if (cupon.producto_id !== null && cupon.producto_id !== productoId) return { ok: false, error: 'Ese código no aplica para este curso.' }
  if (cupon.vigente_hasta && cupon.vigente_hasta < hoy) return { ok: false, error: 'Ese código ya venció.' }
  if (cupon.usos_max !== null) {
    const usados = (await db.prepare("SELECT COUNT(*) n FROM pagos WHERE cupon_id = ? AND estatus IN ('pendiente', 'validado')").bind(cupon.id).first<{ n: number }>())?.n ?? 0
    if (usados >= cupon.usos_max) return { ok: false, error: 'Ese código ya alcanzó su límite de usos.' }
  }
  const descuento = cupon.tipo === 'porcentaje' ? Math.round((base * Math.min(cupon.valor, 100)) / 100) : Math.min(cupon.valor, base)
  return { ok: true, cupon, descuento }
}
