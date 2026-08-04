import type { RouteSeo } from './routes'
import { jsonLdForRoute } from './routes'
import { escapeHtml } from './render'
import {
  DEFAULT_OG_IMAGE,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SITE_LANG,
  SITE_LOCALE,
  SITE_NAME,
  absoluteUrl,
} from './site'

/**
 * Define una sola vez las etiquetas del `<head>` de cada ruta. `useRouteSeo` las
 * aplica en runtime y el plugin de build las serializa en el HTML estático, así
 * que un cambio aquí llega a ambos caminos.
 */

// El index signature `data-*` es lo que unhead espera de una etiqueta suelta.
export interface MetaTag {
  name?: string
  property?: string
  content: string
  [key: `data-${string}`]: string | undefined
}

export interface LinkTag {
  rel: string
  href: string
  hreflang?: string
  [key: `data-${string}`]: string | undefined
}

export function buildMetaTags(route: RouteSeo): MetaTag[] {
  const url = absoluteUrl(route.path)
  const image = absoluteUrl(route.image || DEFAULT_OG_IMAGE)

  return [
    { name: 'description', content: route.description },
    { name: 'keywords', content: route.keywords.join(', ') },
    { name: 'author', content: SITE_NAME },
    { name: 'robots', content: 'index, follow, max-image-preview:large, max-snippet:-1' },

    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: SITE_NAME },
    { property: 'og:locale', content: SITE_LOCALE },
    { property: 'og:url', content: url },
    { property: 'og:title', content: route.title },
    { property: 'og:description', content: route.description },
    { property: 'og:image', content: image },
    { property: 'og:image:secure_url', content: image },
    { property: 'og:image:type', content: 'image/png' },
    { property: 'og:image:width', content: String(OG_IMAGE_WIDTH) },
    { property: 'og:image:height', content: String(OG_IMAGE_HEIGHT) },
    { property: 'og:image:alt', content: route.imageAlt },

    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: route.title },
    { name: 'twitter:description', content: route.description },
    { name: 'twitter:image', content: image },
    { name: 'twitter:image:alt', content: route.imageAlt },
  ]
}

export function buildLinkTags(route: RouteSeo): LinkTag[] {
  const url = absoluteUrl(route.path)
  return [
    { rel: 'canonical', href: url },
    // Un solo idioma por ahora: `x-default` evita que Google adivine variantes.
    { rel: 'alternate', href: url, hreflang: SITE_LANG },
    { rel: 'alternate', href: url, hreflang: 'x-default' },
  ]
}

/** Serializa el `<head>` completo de una ruta para el HTML prerenderizado. */
export function renderHeadTags(route: RouteSeo): string {
  const lines = [`<title>${escapeHtml(route.title)}</title>`]

  for (const link of buildLinkTags(route)) {
    const hreflang = link.hreflang ? ` hreflang="${escapeHtml(link.hreflang)}"` : ''
    lines.push(`<link rel="${escapeHtml(link.rel)}"${hreflang} href="${escapeHtml(link.href)}">`)
  }

  for (const tag of buildMetaTags(route)) {
    const key = tag.name ? 'name' : 'property'
    const value = tag.name ?? tag.property ?? ''
    lines.push(
      `<meta ${key}="${escapeHtml(value)}" content="${escapeHtml(tag.content)}">`,
    )
  }

  for (const block of jsonLdForRoute(route)) {
    // `</script>` dentro de JSON cerraría la etiqueta antes de tiempo.
    const json = JSON.stringify(block).replace(/</g, '\\u003c')
    lines.push(`<script type="application/ld+json">${json}<\/script>`)
  }

  return lines.join('\n    ')
}
