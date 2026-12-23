import { Hono } from 'hono'
import type { Env, Vars } from '../lib/types'
import { pagina } from '../lib/pagina'

// Semblanza basada en la ficha aprobada de la expositora. No mencionar la correduría (está en licencia) ni a Zuberd.
export const expositora = new Hono<{ Bindings: Env; Variables: Vars }>()

const FORMACION = [
  'Licenciada en Derecho por la UNAM, titulada con mención honorífica.',
  'Maestra en Derecho de la Empresa por la Universidad Panamericana, titulada con mención honorífica.',
  'Medalla Gabino Barreda, otorgada por la Universidad Nacional Autónoma de México.',
]
const CERTIFICACIONES = [
  'Certificada por la Unidad de Inteligencia Financiera (UIF) en Prevención de Operaciones con Recursos de Procedencia Ilícita.',
  'Certificación Profesional en Prevención de Lavado de Dinero y Anticorrupción del Instituto Mexicano de Contadores Públicos (IMCP).',
  'Oficial de cumplimiento certificada por la Comisión Nacional Bancaria y de Valores (CNBV) 2021–2026; en proceso de recertificación para 2027–2031.',
  'Agente capacitador externo con registro personal ante la Secretaría del Trabajo y Previsión Social.',
  'Diplomado para la Formación Integral de Oficiales de Cumplimiento Normativo, Transparencia y Anticorrupción.',
]
const TRAYECTORIA = [
  'Subdirectora y Directora en la Dirección General de Normatividad Mercantil de la Secretaría de Economía (2004–2009), a la que ingresó mediante el Servicio Profesional de Carrera.',
  'Consultora y capacitadora de fedatarios públicos, oficiales de cumplimiento, profesionistas y sujetos obligados de la Ley Antilavado.',
  'Cursos, seminarios, congresos y diplomados nacionales e internacionales en PLD ante instituciones como GAFILAT, WCA, Thomson Reuters, Universidad Panamericana, Escuela Bolsa Mexicana de Valores e INACIEP.',
]

expositora.get('/', async (c) => {
  c.set('meta', {
    descripcion: 'Mtra. Adriana Angélica Verde Rocha: más de 25 años de experiencia profesional, 8 en prevención de lavado de dinero. Certificada por la UIF y el IMCP.',
    imagen: '/img/expositora/adriana-verde-rocha.jpg',
  })
  const { results: cursos } = await c.env.DB.prepare(
    "SELECT slug, titulo, tipo FROM productos WHERE publicado = 1 AND expositor LIKE '%Verde%' ORDER BY COALESCE(fecha_evento, '9999'), titulo LIMIT 6"
  ).all<{ slug: string; titulo: string; tipo: string }>()
  return pagina(c, 'Mtra. Adriana Angélica Verde Rocha', <>
    <section class="expositora">
      <img src="/img/expositora/adriana-verde-rocha.jpg" alt="Mtra. Adriana Angélica Verde Rocha" width="320" height="400" class="expositora-foto" />
      <div>
        <p class="eyebrow">Expositora</p>
        <h1>Mtra. Adriana Angélica Verde Rocha</h1>
        <p class="lead">Especialista en Prevención de Lavado de Dinero (PLD), consultora y capacitadora de fedatarios públicos, oficiales de cumplimiento, profesionistas y sujetos obligados de la Ley Antilavado.</p>
        <div class="cifras">
          <div><strong>25+</strong><span>años de experiencia profesional</span></div>
          <div><strong>8</strong><span>años especializada en PLD</span></div>
          <div><strong>UIF · IMCP</strong><span>certificaciones en PLD</span></div>
        </div>
      </div>
    </section>
    <div class="tres-columnas">
      <section><h2>Certificaciones</h2><ul>{CERTIFICACIONES.map((t) => <li>{t}</li>)}</ul></section>
      <section><h2>Trayectoria</h2><ul>{TRAYECTORIA.map((t) => <li>{t}</li>)}</ul></section>
      <section><h2>Formación</h2><ul>{FORMACION.map((t) => <li>{t}</li>)}</ul></section>
    </div>
    {cursos.length > 0 && <>
      <h2>Sus cursos en {c.env.NOMBRE_INSTITUTO}</h2>
      <ul class="lista-cursos">{cursos.map((p) => <li><a href={`/productos/${p.slug}`}>{p.titulo}</a></li>)}</ul>
    </>}
    <p><a class="boton" href="/catalogo">Ver el catálogo</a></p>
  </>)
})
