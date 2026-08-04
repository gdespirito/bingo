import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'
import { ROUTE_SEO, type RouteSeo } from '../src/seo/routes'
import { renderHeadTags } from '../src/seo/meta'
import { renderPrerenderedBody } from '../src/seo/render'
import { SITE_URL, absoluteUrl } from '../src/seo/site'

/**
 * Prerenderiza un HTML por ruta y genera el sitemap.
 *
 * El problema que resuelve: esto es una SPA, y los crawlers de WhatsApp,
 * Facebook, X y LinkedIn no ejecutan JavaScript. Sin prerender, compartir
 * `/generar` mostraría el título y la imagen de la home. Con prerender, cada
 * ruta se sirve como un HTML propio con sus meta tags, su JSON-LD y su texto
 * ya presentes en la respuesta.
 *
 * El `index.html` fuente delimita con marcadores las zonas que se reemplazan;
 * lo que queda escrito entre ellos es el fallback si el plugin no corre.
 */

const HEAD_START = '<!-- seo:head:start -->'
const HEAD_END = '<!-- seo:head:end -->'
const BODY_START = '<!-- seo:body:start -->'
const BODY_END = '<!-- seo:body:end -->'

function replaceBetween(html: string, start: string, end: string, content: string, label: string) {
  const from = html.indexOf(start)
  const to = html.indexOf(end)
  if (from === -1 || to === -1 || to < from) {
    throw new Error(
      `[seo] faltan los marcadores ${start} / ${end} en index.html (bloque ${label}). ` +
        'El prerender los necesita para inyectar la metadata de cada ruta.',
    )
  }
  return html.slice(0, from + start.length) + content + html.slice(to)
}

function buildRouteHtml(template: string, route: RouteSeo): string {
  let html = replaceBetween(template, HEAD_START, HEAD_END, `\n    ${renderHeadTags(route)}\n    `, 'head')
  html = replaceBetween(html, BODY_START, BODY_END, `\n${renderPrerenderedBody(route)}\n`, 'body')
  return html
}

function buildSitemap(lastmod: string): string {
  const urls = ROUTE_SEO.map((route) => {
    const priority = route.path === '/' ? '1.0' : route.path === '/generar' ? '0.9' : '0.7'
    return [
      '  <url>',
      `    <loc>${absoluteUrl(route.path)}</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      '    <changefreq>weekly</changefreq>',
      `    <priority>${priority}</priority>`,
      `    <image:image><image:loc>${absoluteUrl(route.image)}</image:loc><image:title>${route.breadcrumb}</image:title></image:image>`,
      '  </url>',
    ].join('\n')
  }).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>
`
}

function buildRobots(): string {
  return `User-agent: *
Allow: /

# Los crawlers de IA que envían tráfico de vuelta son bienvenidos.
User-agent: GPTBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

Host: ${SITE_URL.replace(/^https?:\/\//, '')}
Sitemap: ${SITE_URL}/sitemap.xml
`
}

export function seoPlugin(): Plugin {
  let outDir = 'dist'

  return {
    name: 'bingoo-seo',
    apply: 'build',

    configResolved(config) {
      outDir = config.build.outDir
    },

    async closeBundle() {
      const indexPath = join(outDir, 'index.html')
      const template = await readFile(indexPath, 'utf-8')
      const lastmod = new Date().toISOString().slice(0, 10)

      for (const route of ROUTE_SEO) {
        const html = buildRouteHtml(template, route)

        if (route.path === '/') {
          await writeFile(indexPath, html, 'utf-8')
          continue
        }

        // Se escriben las dos formas para que nginx sirva `/generar` y
        // `/generar/` sin redirecciones que diluyan la URL canónica.
        const flat = join(outDir, `${route.path.replace(/^\//, '')}.html`)
        const nested = join(outDir, route.path.replace(/^\//, ''), 'index.html')
        await mkdir(dirname(nested), { recursive: true })
        await writeFile(flat, html, 'utf-8')
        await writeFile(nested, html, 'utf-8')
      }

      await writeFile(join(outDir, 'sitemap.xml'), buildSitemap(lastmod), 'utf-8')
      await writeFile(join(outDir, 'robots.txt'), buildRobots(), 'utf-8')

      this.info?.(`prerenderizadas ${ROUTE_SEO.length} rutas + sitemap.xml + robots.txt`)
    },
  }
}
