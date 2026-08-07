import { SITE_NAME, absoluteUrl } from './site'

/**
 * Fuente única de verdad del SEO de cada ruta: la usa `useRouteSeo` en runtime
 * para las meta tags, `SeoContent.vue` para el texto visible y el plugin de
 * build para prerenderizar un HTML por ruta (los crawlers de WhatsApp, Facebook
 * y X no ejecutan JavaScript, así que sin prerender solo verían el index).
 *
 * Sin dependencias de Vue ni del DOM: este módulo también corre en Node.
 */

export interface FaqEntry {
  question: string
  answer: string
}

export interface ContentSection {
  heading: string
  paragraphs: string[]
}

export interface HowToStep {
  name: string
  text: string
}

export interface RouteSeo {
  /** Ruta tal como la define vue-router. */
  path: string
  /** Nombre de la ruta en vue-router: enlaza esta metadata con la vista. */
  name: string
  title: string
  description: string
  keywords: string[]
  image: string
  imageAlt: string
  /** Título corto para migas de pan y para el `<h2>` del contenido. */
  breadcrumb: string
  /** Encabezado principal del bloque de contenido indexable. */
  contentHeading: string
  sections: ContentSection[]
  faq: FaqEntry[]
  howTo?: {
    name: string
    steps: HowToStep[]
  }
}

export const ROUTE_SEO: RouteSeo[] = [
  {
    path: '/',
    name: 'board',
    title: 'Bingo Online Gratis — Tablero Digital de 75 Bolitas | Bingoo',
    description:
      'Tablero de bingo online gratis con 75 números, voz que canta las bolitas y detección automática de cartón ganador. Sin registro, sin descargas y funciona en el celular.',
    keywords: [
      'bingo online',
      'bingo online gratis',
      'tablero de bingo',
      'jugar bingo gratis',
      'bingo virtual',
      'cantar bingo',
      'bingo 75 bolas',
      'bingo en español',
    ],
    image: '/og/bingoo-og.png',
    imageAlt: 'Tablero de bingo online de Bingoo con los 75 números en columnas B-I-N-G-O',
    breadcrumb: 'Tablero',
    contentHeading: 'Bingo online gratis para jugar donde quieras',
    sections: [
      {
        heading: '¿Qué es Bingoo?',
        paragraphs: [
          'Bingoo es un tablero de bingo online gratuito que reemplaza al bombo y a las bolitas de plástico. Marcas los números desde el celular, el computador o el tablet y todos los que juegan contigo ven el mismo tablero proyectado en la pantalla.',
          'No necesitas crear una cuenta ni instalar nada: la partida se guarda sola en tu navegador, así que puedes cerrar la pestaña y retomar donde ibas. Es ideal para cumpleaños, celebraciones familiares, bingos de curso, actividades de empresa y campañas solidarias.',
        ],
      },
      {
        heading: 'Cómo jugar al bingo con el tablero digital',
        paragraphs: [
          'El bingo de 75 bolitas se juega con un cartón de 5x5 dividido en las columnas B (1-15), I (16-30), N (31-45), G (46-60) y O (61-75). La casilla del centro es libre. Quien canta la partida va sacando números al azar y los jugadores marcan sus cartones.',
          'En Bingoo cada número tocado queda marcado con el color de su columna y aparece en el historial, así nadie discute si un número salió o no. La voz integrada canta cada bolita en español para que no tengas que gritar toda la tarde.',
        ],
      },
      {
        heading: 'Modos de juego incluidos',
        paragraphs: [
          'Además del cartón completo, Bingoo trae los patrones clásicos L, U, O y X. Al cambiar de modo, la app recalcula qué casillas hacen falta y avisa automáticamente cuándo un cartón guardado ya ganó.',
          'Puedes encadenar varias rondas en la misma partida: juega primero una línea, después la X y termina con el cartón lleno sin tener que repartir cartones nuevos.',
        ],
      },
    ],
    howTo: {
      name: 'Cómo jugar al bingo online con Bingoo',
      steps: [
        {
          name: 'Abre el tablero',
          text: 'Entra a bingoo.app y proyecta o comparte la pantalla con tablero de 75 números.',
        },
        {
          name: 'Reparte los cartones',
          text: 'Genera cartones aleatorios para imprimir o carga los cartones físicos que ya tienes.',
        },
        {
          name: 'Canta los números',
          text: 'Toca cada número que sale del bombo. La voz lo anuncia y queda registrado en el historial.',
        },
        {
          name: 'Confirma el ganador',
          text: 'Revisa los cartones guardados: la app marca solo el que completó el patrón del modo activo.',
        },
      ],
    },
    faq: [
      {
        question: '¿Bingoo es realmente gratis?',
        answer:
          'Sí. El tablero, el generador de cartones, la voz y el historial son gratuitos y sin registro. No hay versión de pago ni límite de partidas.',
      },
      {
        question: '¿Cuántos números tiene el bingo?',
        answer:
          'Esta modalidad usa 75 números repartidos en cinco columnas: B del 1 al 15, I del 16 al 30, N del 31 al 45, G del 46 al 60 y O del 61 al 75.',
      },
      {
        question: '¿Necesito internet durante toda la partida?',
        answer:
          'Necesitas conexión para abrir la página. Después la partida se guarda en tu propio navegador, así que una caída breve de internet no borra los números cantados.',
      },
      {
        question: '¿Funciona en el celular?',
        answer:
          'Sí, el tablero está pensado para pantallas táctiles y se adapta a celulares, tablets y computadores. También puedes proyectarlo en un televisor.',
      },
    ],
  },
  {
    path: '/generar',
    name: 'generate',
    title: 'Generar Cartones de Bingo para Imprimir Gratis | Bingoo',
    description:
      'Generador de cartones de bingo aleatorios listos para imprimir gratis. Elige cuántos cartones necesitas, imprímelos en hoja carta y guárdalos en la app con un clic.',
    keywords: [
      'generar cartones de bingo',
      'cartones de bingo para imprimir',
      'cartones de bingo gratis',
      'generador de cartones de bingo',
      'cartones de bingo pdf',
      'cartones de bingo aleatorios',
    ],
    image: '/og/bingoo-og-generar.png',
    imageAlt: 'Hoja con varios cartones de bingo generados para imprimir',
    breadcrumb: 'Generar cartones',
    contentHeading: 'Generador de cartones de bingo para imprimir',
    sections: [
      {
        heading: 'Cartones aleatorios listos en segundos',
        paragraphs: [
          'Indica cuántos cartones necesitas y el generador arma cada uno respetando el rango de cada columna del bingo de 75 bolitas: B del 1 al 15, I del 16 al 30, N del 31 al 45, G del 46 al 60 y O del 61 al 75, con la casilla del centro libre.',
          'Cada cartón se genera al azar en tu propio navegador, así que dos cartones nunca salen iguales y no tienes que revisar planillas ni pagar por packs de cartones.',
        ],
      },
      {
        heading: 'Imprimir cartones de bingo en hoja carta',
        paragraphs: [
          'La vista de impresión está calibrada para hoja carta y aprovecha el espacio para que entren varios cartones por página. Usa la impresión del navegador y salen listos para recortar y repartir.',
          'Si prefieres no imprimir, puedes guardar los cartones generados en "Mis Cartones" y seguirlos desde la pantalla mientras se canta la partida.',
        ],
      },
    ],
    howTo: {
      name: 'Cómo generar e imprimir cartones de bingo',
      steps: [
        {
          name: 'Elige la cantidad',
          text: 'Selecciona cuántos cartones necesitas según el número de jugadores.',
        },
        {
          name: 'Genera los cartones',
          text: 'La app crea cartones aleatorios y sin repetir números dentro de cada columna.',
        },
        {
          name: 'Imprime o guarda',
          text: 'Imprime la hoja en formato carta o guarda los cartones en la app para seguirlos en pantalla.',
        },
      ],
    },
    faq: [
      {
        question: '¿Cuántos cartones de bingo puedo generar?',
        answer:
          'Puedes generar tandas de cartones tantas veces como quieras. Cada tanda se arma al instante y es gratis.',
      },
      {
        question: '¿Los cartones se repiten?',
        answer:
          'Cada cartón se genera al azar, por lo que la probabilidad de que dos cartones salgan idénticos es prácticamente nula.',
      },
      {
        question: '¿En qué tamaño de hoja se imprimen?',
        answer:
          'La vista de impresión está pensada para hoja carta, el formato estándar en Chile y Latinoamérica.',
      },
      {
        question: '¿Puedo generar cartones sin imprimirlos?',
        answer:
          'Sí. Puedes guardarlos en "Mis Cartones" y la app va marcando los números cantados directamente en pantalla.',
      },
    ],
  },
  {
    path: '/cartones',
    name: 'cards',
    title: 'Mis Cartones de Bingo — Escanea y Sigue tus Cartones | Bingoo',
    description:
      'Guarda tus cartones de bingo y sigue automáticamente cuáles van ganando. Fotografía un cartón físico y la inteligencia artificial lee los números por ti.',
    keywords: [
      'cartones de bingo personalizados',
      'escanear carton de bingo',
      'guardar cartones de bingo',
      'detector de bingo',
      'seguir cartones de bingo',
    ],
    image: '/og/bingoo-og-cartones.png',
    imageAlt: 'Cartón de bingo digital con los números cantados ya marcados',
    breadcrumb: 'Mis cartones',
    contentHeading: 'Sigue tus cartones de bingo automáticamente',
    sections: [
      {
        heading: 'Carga el cartón con una foto',
        paragraphs: [
          'Si juegas con cartones de papel, sácale una foto y la app lee los 24 números con reconocimiento de imagen. Sirve también para fotos tomadas desde un iPhone en formato HEIC, que se convierten solas.',
          'Si prefieres escribirlos, el editor te deja ingresar los números casilla por casilla y avisa si algún valor queda fuera del rango de su columna.',
        ],
      },
      {
        heading: 'Detección automática de bingo',
        paragraphs: [
          'A medida que se cantan los números, cada cartón guardado se va marcando solo. Cuando uno completa el patrón del modo activo —cartón lleno, L, U, O o X— la app lo destaca de inmediato.',
          'Así puedes seguir varios cartones a la vez sin perder de vista ninguno, incluso cuando la partida se pone rápida.',
        ],
      },
    ],
    faq: [
      {
        question: '¿Cómo cargo un cartón de bingo físico?',
        answer:
          'Sácale una foto desde la sección Mis Cartones. La app extrae los números automáticamente y te deja corregir cualquier casilla antes de guardar.',
      },
      {
        question: '¿Se guardan mis cartones si cierro la página?',
        answer:
          'Sí. Los cartones quedan almacenados en tu propio navegador, no en un servidor, y siguen ahí la próxima vez que entres.',
      },
      {
        question: '¿Cuántos cartones puedo seguir a la vez?',
        answer:
          'No hay un límite fijo: puedes guardar los cartones de toda la mesa y la app revisa todos en paralelo con cada número cantado.',
      },
    ],
  },
  {
    path: '/grabar',
    name: 'record',
    title: 'Graba tu Voz para Cantar el Bingo | Bingoo',
    description:
      'Graba los 75 números del bingo con tu propia voz y descárgalos como audio para usarlos en tus partidas. Ideal para darle un toque personal a la celebración.',
    keywords: [
      'grabar voz bingo',
      'audio para bingo',
      'cantar numeros de bingo',
      'voz bingo español',
      'sonidos de bingo',
    ],
    image: '/og/bingoo-og-grabar.png',
    imageAlt: 'Pantalla de grabación de voz para los números del bingo',
    breadcrumb: 'Grabar audio',
    contentHeading: 'Graba tu propia voz para cantar el bingo',
    sections: [
      {
        heading: 'Una voz conocida en vez de una sintética',
        paragraphs: [
          'La app trae voces en español listas para usar, pero nada le gana a escuchar a la abuela, al profe jefe o al anfitrión de la fiesta cantando las bolitas. Aquí grabas los 75 números uno por uno, con la posibilidad de repetir cualquiera que no te haya gustado.',
          'Al terminar puedes descargar todas las grabaciones en un archivo comprimido para guardarlas o reutilizarlas en la próxima partida.',
        ],
      },
      {
        heading: 'Graba a tu ritmo',
        paragraphs: [
          'No necesitas hacerlo en una sola sesión: puedes saltar directo a un número, escuchar cómo quedó y volver a grabarlo. El avance se mantiene mientras trabajas en la lista completa.',
          'Todo el proceso ocurre en tu navegador con el micrófono del dispositivo, sin subir tu voz a ningún servidor.',
        ],
      },
    ],
    faq: [
      {
        question: '¿Necesito un micrófono especial?',
        answer:
          'No. Basta con el micrófono del celular o del computador; la app pide permiso al navegador antes de empezar a grabar.',
      },
      {
        question: '¿Dónde quedan mis grabaciones?',
        answer:
          'Se quedan en tu dispositivo. Puedes descargarlas como archivo comprimido cuando termines de grabar los números.',
      },
      {
        question: '¿Puedo grabar solo algunos números?',
        answer:
          'Sí, puedes saltar al número que quieras y grabar únicamente los que te interesen.',
      },
    ],
  },
  {
    path: '/terminos',
    name: 'terms',
    title: 'Términos de Uso de las Voces Donadas | Bingoo',
    description:
      'Términos que acepta quien dona su voz a Bingoo: qué significa ceder la grabación, cómo se usan tu nombre y tu correo, y cómo pedir que se retire una voz ya publicada.',
    keywords: [
      'términos de uso bingoo',
      'donar voz bingo',
      'ceder voz bingo online',
      'grabar voz para bingo términos',
    ],
    // Página legal, no algo pensado para compartirse: reutiliza la imagen de
    // la home en vez de generar una propia para redes sociales.
    image: '/og/bingoo-og.png',
    imageAlt: 'Tablero de bingo online de Bingoo con los 75 números en columnas B-I-N-G-O',
    breadcrumb: 'Términos',
    contentHeading: 'Términos de uso de las voces donadas a Bingoo',
    sections: [
      {
        heading: 'Qué acepta quien dona su voz',
        paragraphs: [
          'Quien graba y envía su voz para que la use la comunidad de Bingoo declara que es la autora o el autor de la grabación y cede su uso de forma gratuita e indefinida, para que la use cualquier persona que juegue con la aplicación.',
          'La voz se publica con el nombre que la persona le puso a la voz al enviarla -no su nombre propio- y ese nombre de la voz queda visible para todos. El correo que deja solo sirve para avisarle si su voz fue aprobada o rechazada: no se publica ni se comparte.',
        ],
      },
      {
        heading: 'La grabación sigue siendo de quien la donó',
        paragraphs: [
          'La cesión no es exclusiva y solo cubre el uso dentro de Bingoo: quien dona su voz puede seguir usando esos mismos audios donde quiera. Bingoo no puede venderlos ni cederlos a un tercero para un uso distinto de hacer sonar los números del juego.',
          'Solo se puede enviar la voz propia. Si la grabación es de otra persona, esa persona tiene que aceptar estos términos; si es de un menor de 18 años, quien envía tiene que ser su madre, padre o quien lo tenga legalmente a cargo.',
        ],
      },
      {
        heading: 'Revisión y retiro de una voz',
        paragraphs: [
          'Bingoo revisa cada voz antes de publicarla y puede rechazarla o retirarla en cualquier momento, sin necesidad de dar una explicación.',
          'Quien quiera que una voz ya publicada se retire puede escribir indicando el nombre con el que se publicó. Al retirarla deja de ofrecerse y sus audios se borran del servidor, aunque los navegadores de quienes ya la escucharon pueden conservar una copia en caché por un tiempo.',
        ],
      },
      {
        heading: 'Qué datos se guardan',
        paragraphs: [
          'Además de los audios se guardan el correo -solo para avisar el resultado de la revisión-, la dirección IP y la fecha en que se aceptaron estos términos como constancia, y la versión del texto que estaba vigente en ese momento.',
          'Quien donó su voz puede pedir en cualquier momento acceder a esos datos, corregirlos o eliminarlos. Eliminar los datos es independiente de retirar la voz: se puede pedir una cosa, la otra, o las dos.',
        ],
      },
    ],
    faq: [
      {
        question: '¿Recibo pago por donar mi voz?',
        answer:
          'No. La cesión es gratuita: Bingoo no paga por las grabaciones y quien las dona no puede reclamar derechos económicos sobre su uso después.',
      },
      {
        question: '¿Se publica mi correo junto a mi voz?',
        answer:
          'No. El correo solo se usa para avisar si la grabación fue aprobada o rechazada; nunca se publica ni se comparte con terceros.',
      },
      {
        question: '¿Puedo pedir que retiren mi voz después de publicada?',
        answer:
          'Sí. Basta con escribir indicando el nombre con el que se publicó tu voz para pedir que se retire, sin dar explicaciones. Deja de ofrecerse y sus audios se borran del servidor, aunque los navegadores de quienes ya la escucharon pueden conservar una copia en caché por un tiempo.',
      },
      {
        question: '¿Puedo seguir usando mi grabación en otra parte?',
        answer:
          'Sí. La cesión no es exclusiva y solo cubre el uso dentro de Bingoo: la grabación sigue siendo tuya y puedes usarla, compartirla o publicarla donde quieras.',
      },
      {
        question: '¿Puedo enviar la voz de otra persona o de un niño?',
        answer:
          'Solo si esa persona acepta estos términos. Si es menor de 18 años, quien envía la grabación tiene que ser su madre, padre o quien lo tenga legalmente a cargo.',
      },
    ],
  },
]

const BY_NAME = new Map(ROUTE_SEO.map((r) => [r.name, r]))
const BY_PATH = new Map(ROUTE_SEO.map((r) => [r.path, r]))

export function getRouteSeo(nameOrPath: string | undefined | null): RouteSeo {
  if (!nameOrPath) return ROUTE_SEO[0]!
  return BY_NAME.get(nameOrPath) ?? BY_PATH.get(nameOrPath) ?? ROUTE_SEO[0]!
}

/** JSON-LD de migas de pan: le da a Google la jerarquía Inicio > Sección. */
export function breadcrumbJsonLd(route: RouteSeo) {
  const items = [{ name: 'Inicio', item: absoluteUrl('/') }]
  if (route.path !== '/') items.push({ name: route.breadcrumb, item: absoluteUrl(route.path) })

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      item: entry.item,
    })),
  }
}

/** JSON-LD de preguntas frecuentes: habilita el resultado enriquecido de FAQ. */
export function faqJsonLd(route: RouteSeo) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: route.faq.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: { '@type': 'Answer', text: entry.answer },
    })),
  }
}

/** JSON-LD del paso a paso, cuando la ruta describe un procedimiento. */
export function howToJsonLd(route: RouteSeo) {
  if (!route.howTo) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: route.howTo.name,
    inLanguage: 'es',
    step: route.howTo.steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.name,
      text: step.text,
    })),
  }
}

/** Ficha de la aplicación. Solo va en la home para no repetirla en cada ruta. */
export function webApplicationJsonLd() {
  const home = ROUTE_SEO[0]!
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    alternateName: 'Bingoo — Bingo Online',
    url: absoluteUrl('/'),
    description: home.description,
    applicationCategory: 'GameApplication',
    applicationSubCategory: 'Bingo',
    operatingSystem: 'Web, Android, iOS',
    browserRequirements: 'Requiere un navegador con JavaScript habilitado',
    inLanguage: 'es',
    isAccessibleForFree: true,
    image: absoluteUrl(home.image),
    screenshot: absoluteUrl(home.image),
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'CLP' },
    featureList: [
      'Tablero de bingo de 75 números',
      'Voz que canta los números en español',
      'Generador de cartones para imprimir',
      'Lectura de cartones desde una foto',
      'Modos de juego: cartón lleno, L, U, O y X',
      'Detección automática del cartón ganador',
    ],
  }
}

/** Todos los bloques JSON-LD que corresponden a una ruta. */
export function jsonLdForRoute(route: RouteSeo): object[] {
  const blocks: object[] = [breadcrumbJsonLd(route)]
  if (route.path === '/') blocks.push(webApplicationJsonLd())
  const howTo = howToJsonLd(route)
  if (howTo) blocks.push(howTo)
  if (route.faq.length) blocks.push(faqJsonLd(route))
  return blocks
}
