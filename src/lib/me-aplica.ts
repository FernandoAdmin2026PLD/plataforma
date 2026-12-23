// Cuestionario "¿Me aplica?": preguntas en lenguaje sencillo que llevan a la fracción del Art. 17 LFPIORPI
// y a la ruta de la plataforma que le corresponde.

export type Pregunta = {
  id: string
  texto: string
  ayuda?: string
  fraccion: string
  actividad: string // Nombre corto de la actividad vulnerable
  ruta: 'fedatarios' | 'inmobiliarias' | 'contadores' | 'asociaciones' | 'oficiales'
  umbral?: string // id de la modalidad en la calculadora (src/lib/umbrales.ts)
}

export type Seccion = { titulo: string; preguntas: Pregunta[] }

export const SECCIONES: Seccion[] = [
  {
    titulo: 'Inmuebles',
    preguntas: [
      { id: 'inmuebles', texto: 'Construyo, desarrollo o vendo inmuebles, o intermedio en su compraventa', ayuda: 'Desarrolladoras, constructoras que venden, inmobiliarias y brokers.', fraccion: 'V', actividad: 'Desarrollo e intermediación inmobiliaria', ruta: 'inmobiliarias', umbral: 'V' },
      { id: 'preventa', texto: 'Recibo dinero de clientes para un desarrollo inmobiliario', ayuda: 'Preventas, apartados o aportaciones para un proyecto que se venderá o rentará.', fraccion: 'V Bis', actividad: 'Recepción de recursos para desarrollo inmobiliario', ruta: 'inmobiliarias', umbral: 'V-Bis' },
      { id: 'renta', texto: 'Rento casas, departamentos, locales, oficinas o bodegas', fraccion: 'XV', actividad: 'Arrendamiento de inmuebles', ruta: 'inmobiliarias', umbral: 'XV' },
    ],
  },
  {
    titulo: 'Fe pública y servicios profesionales',
    preguntas: [
      { id: 'notario', texto: 'Soy notario público', fraccion: 'XII', actividad: 'Fe pública (notarios)', ruta: 'fedatarios', umbral: 'XII-not-inmuebles' },
      { id: 'corredor', texto: 'Soy corredor público', fraccion: 'XII', actividad: 'Fe pública (corredores)', ruta: 'fedatarios', umbral: 'XII-cor-avaluos' },
      { id: 'facilitador', texto: 'Soy facilitador certificado de mecanismos alternativos de solución de controversias', fraccion: 'XII', actividad: 'Facilitadores de MASC', ruta: 'fedatarios' },
      { id: 'profesional', texto: 'Como contador, abogado o profesionista independiente, manejo bienes, dinero, cuentas o sociedades de mis clientes en su nombre', ayuda: 'Por ejemplo: compras o ventas de inmuebles, administración de recursos o cuentas, constitución o administración de empresas por cuenta del cliente.', fraccion: 'XI', actividad: 'Servicios profesionales independientes', ruta: 'contadores', umbral: 'XI' },
    ],
  },
  {
    titulo: 'Asociaciones',
    preguntas: [
      { id: 'donativos', texto: 'Mi asociación o sociedad sin fines de lucro recibe donativos', fraccion: 'XIII', actividad: 'Recepción de donativos', ruta: 'asociaciones', umbral: 'XIII' },
    ],
  },
  {
    titulo: 'Comercio y otros servicios',
    preguntas: [
      { id: 'vehiculos', texto: 'Vendo autos, motos, barcos o aviones, nuevos o usados', fraccion: 'VIII', actividad: 'Comercialización de vehículos', ruta: 'oficiales', umbral: 'VIII' },
      { id: 'joyas', texto: 'Vendo joyas, relojes, metales o piedras preciosas', fraccion: 'VI', actividad: 'Joyería, relojería y metales preciosos', ruta: 'oficiales', umbral: 'VI' },
      { id: 'arte', texto: 'Vendo o subasto obras de arte', fraccion: 'VII', actividad: 'Obras de arte', ruta: 'oficiales', umbral: 'VII' },
      { id: 'blindaje', texto: 'Blindo vehículos o inmuebles', fraccion: 'IX', actividad: 'Blindaje', ruta: 'oficiales', umbral: 'IX' },
      { id: 'prestamos', texto: 'Presto dinero u otorgo créditos sin ser banco ni entidad financiera', ayuda: 'Incluye casas de empeño y préstamos con o sin garantía.', fraccion: 'IV', actividad: 'Préstamos por no entidades financieras', ruta: 'oficiales', umbral: 'IV' },
      { id: 'tarjetas', texto: 'Emito o vendo tarjetas de crédito o de servicio no bancarias, tarjetas prepagadas, vales o monederos', fraccion: 'II', actividad: 'Tarjetas y vales', ruta: 'oficiales', umbral: 'II-credito' },
      { id: 'sorteos', texto: 'Organizo juegos con apuesta, concursos o sorteos', fraccion: 'I', actividad: 'Juegos, concursos y sorteos', ruta: 'oficiales', umbral: 'I' },
      { id: 'cheques', texto: 'Vendo cheques de viajero', fraccion: 'III', actividad: 'Cheques de viajero', ruta: 'oficiales', umbral: 'III' },
      { id: 'valores', texto: 'Traslado o custodio dinero o valores', fraccion: 'X', actividad: 'Traslado y custodia de valores', ruta: 'oficiales', umbral: 'X' },
      { id: 'aduanas', texto: 'Soy agente o agencia aduanal', fraccion: 'XIV', actividad: 'Servicios de comercio exterior', ruta: 'oficiales', umbral: 'XIV-vehiculos' },
      { id: 'cripto', texto: 'Ofrezco compra, venta o intercambio de criptomonedas u otros activos virtuales', fraccion: 'XVI', actividad: 'Activos virtuales', ruta: 'oficiales', umbral: 'XVI' },
    ],
  },
]

export const PREGUNTAS = SECCIONES.flatMap((s) => s.preguntas)

// La ruta que más le conviene: la de la primera respuesta en este orden de prioridad.
const PRIORIDAD: Pregunta['ruta'][] = ['fedatarios', 'inmobiliarias', 'contadores', 'asociaciones', 'oficiales']

export function rutaSugerida(marcadas: Pregunta[]): Pregunta['ruta'] | null {
  for (const r of PRIORIDAD) if (marcadas.some((p) => p.ruta === r)) return r
  return null
}
