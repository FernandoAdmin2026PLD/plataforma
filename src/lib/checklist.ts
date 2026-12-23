// Checklist de obligaciones por ruta. Los id se guardan en checklist_avance: no cambiarlos una vez publicados.
// Fundamentos: LFPIORPI vigente (reforma DOF 16/07/2025) y minisitio de Actividades Vulnerables del SAT.

export type Punto = {
  id: string
  grupo: 'Registro' | 'Conoce a tu cliente' | 'Avisos' | 'Control interno' | 'Tu fracción'
  texto: string
  detalle?: string
  fundamento?: string
  enlace?: { href: string; texto: string }
  rutas?: string[] // si se omite, aplica a todas
}

export const PUNTOS: Punto[] = [
  { id: 'alta', grupo: 'Registro', texto: 'Estoy dado de alta como actividad vulnerable en el portal de Prevención de Lavado de Dinero del SAT',
    detalle: 'El alta se hace en el Sistema del Portal de Prevención de Lavado de Dinero (SPPLD).', fundamento: 'Minisitio de Actividades Vulnerables del SAT' },
  { id: 'actualizacion', grupo: 'Registro', texto: 'Mi registro está actualizado (domicilios, establecimientos y actividades)',
    detalle: 'Si dejas de realizar la actividad, también debes darte de baja.', fundamento: 'Minisitio de Actividades Vulnerables del SAT' },
  { id: 'responsable', grupo: 'Registro', texto: 'Si soy persona moral, designé a un representante encargado del cumplimiento',
    fundamento: 'Art. 20 LFPIORPI' },

  { id: 'identificacion', grupo: 'Conoce a tu cliente', texto: 'Identifico a mis clientes y verifico su identidad con documentos oficiales cuando la operación alcanza el umbral de identificación',
    fundamento: 'Art. 18 LFPIORPI', enlace: { href: '/herramientas/umbrales', texto: 'Consulta tus umbrales' } },
  { id: 'beneficiario', grupo: 'Conoce a tu cliente', texto: 'Identifico al beneficiario controlador de cada cliente',
    detalle: 'A partir del 1 de junio de 2027 el dato del beneficiario controlador va en cada aviso.', fundamento: 'Art. 18 LFPIORPI' },
  { id: 'expediente', grupo: 'Conoce a tu cliente', texto: 'Integro un expediente por cliente y lo conservo al menos 10 años desde la operación',
    fundamento: 'Art. 18, fr. IV LFPIORPI' },

  { id: 'avisos', grupo: 'Avisos', texto: 'Presento mis avisos a más tardar el día 17 del mes siguiente, o en el día que me toca según mi RFC',
    fundamento: 'Art. 23 LFPIORPI', enlace: { href: '/herramientas/calendario', texto: 'Ver mi calendario de avisos' } },
  { id: 'uma', grupo: 'Avisos', texto: 'Cada 1 de febrero reviso mis umbrales en pesos con la nueva UMA',
    enlace: { href: '/herramientas/umbrales', texto: 'Calculadora de umbrales' } },
  { id: 'formatos2027', grupo: 'Avisos', texto: 'Estoy listo para presentar avisos con los nuevos formatos de la UIF desde el 1 de junio de 2027',
    detalle: 'Hasta el 30 de junio de 2027 se pueden corregir con los formatos anteriores avisos ya presentados.' },
  { id: 'efectivo', grupo: 'Avisos', texto: 'Respeto las restricciones al uso de efectivo en las operaciones que la ley prohíbe liquidar en efectivo',
    fundamento: 'Art. 32 LFPIORPI', enlace: { href: '/herramientas/multas', texto: 'Ver las multas' } },

  { id: 'lineamientos', grupo: 'Control interno', texto: 'Cuento con lineamientos internos (manual) para cumplir mis obligaciones',
    fundamento: 'Minisitio de Actividades Vulnerables del SAT' },
  { id: 'capacitacion', grupo: 'Control interno', texto: 'Mi personal y yo recibimos capacitación en prevención de lavado de dinero',
    enlace: { href: '/catalogo', texto: 'Ver cursos' } },

  { id: 'fr-xii', grupo: 'Tu fracción', rutas: ['fedatarios'], texto: 'Identifico al cliente en todos los actos de la fracción XII y doy aviso según el tipo de acto',
    detalle: 'En notarios, por ejemplo, los poderes irrevocables y la constitución o modificación de personas morales se avisan siempre.',
    enlace: { href: '/herramientas/umbrales?actividad=XII-not-inmuebles', texto: 'Umbrales de la fracción XII' } },
  { id: 'fr-inmuebles', grupo: 'Tu fracción', rutas: ['inmobiliarias'], texto: 'Distingo si mi operación es de la fracción V, V Bis o XV y aplico sus umbrales',
    detalle: 'En arrendamiento (XV) los umbrales se miden con el valor mensual de la renta.',
    enlace: { href: '/herramientas/umbrales?actividad=XV', texto: 'Umbrales de arrendamiento' } },
  { id: 'fr-xi', grupo: 'Tu fracción', rutas: ['contadores'], texto: 'Identifico al cliente cuando preparo o realizo actos por su cuenta y doy aviso cuando hago operaciones financieras en su nombre',
    enlace: { href: '/herramientas/umbrales?actividad=XI', texto: 'Fracción XI' } },
  { id: 'fr-xiii', grupo: 'Tu fracción', rutas: ['asociaciones'], texto: 'Identifico a los donantes desde 1,605 UMA y doy aviso desde 3,210 UMA',
    enlace: { href: '/herramientas/umbrales?actividad=XIII', texto: 'Umbrales de donativos' } },
  { id: 'fr-comercio', grupo: 'Tu fracción', rutas: ['comercio'], texto: 'Conozco los umbrales de mi fracción y los reviso en cada operación',
    enlace: { href: '/herramientas/me-aplica', texto: '¿Qué fracción me toca?' } },
]

export const GRUPOS_CHECKLIST: Punto['grupo'][] = ['Registro', 'Conoce a tu cliente', 'Avisos', 'Control interno', 'Tu fracción']

export const puntosDeRuta = (ruta: string | null) => PUNTOS.filter((p) => !p.rutas || (ruta !== null && p.rutas.includes(ruta)))
