import { describe, it, expect } from 'vitest'
import router from '@/router'
import { ROUTE_SEO, getRouteSeo, jsonLdForRoute } from '../routes'
import { buildLinkTags, buildMetaTags, renderHeadTags } from '../meta'
import { renderPrerenderedBody, renderSeoContentHtml } from '../render'

function metaContent(route: (typeof ROUTE_SEO)[number], key: string): string | undefined {
  return buildMetaTags(route).find((tag) => tag.name === key || tag.property === key)?.content
}

describe('cobertura de rutas', () => {
  it('toda ruta del router tiene metadata SEO', () => {
    const routerPaths = router.getRoutes().map((r) => r.path).sort()
    const seoPaths = ROUTE_SEO.map((r) => r.path).sort()
    expect(seoPaths).toEqual(routerPaths)
  })

  it('los nombres calzan con los del router', () => {
    const routerNames = router.getRoutes().map((r) => r.name).sort()
    const seoNames = ROUTE_SEO.map((r) => r.name).sort()
    expect(seoNames).toEqual(routerNames)
  })

  it('cae en la home cuando el nombre no existe', () => {
    expect(getRouteSeo('no-existe').path).toBe('/')
    expect(getRouteSeo(undefined).path).toBe('/')
  })
})

describe('contenido de /terminos', () => {
  it('aclara que lo que se publica es el nombre de la voz, no el nombre propio de quien la donó', () => {
    const texto = getRouteSeo('terms')
      .sections.flatMap((s) => s.paragraphs)
      .join(' ')
    expect(texto).toContain('no su nombre propio')
  })
})

describe('calidad de title y description', () => {
  it.each(ROUTE_SEO)('$path tiene un title dentro del largo que muestra Google', (route) => {
    expect(route.title.length).toBeGreaterThan(20)
    expect(route.title.length).toBeLessThanOrEqual(70)
  })

  it.each(ROUTE_SEO)('$path tiene una description dentro del largo útil', (route) => {
    expect(route.description.length).toBeGreaterThan(70)
    expect(route.description.length).toBeLessThanOrEqual(200)
  })

  it('no repite titles ni descriptions entre rutas', () => {
    expect(new Set(ROUTE_SEO.map((r) => r.title)).size).toBe(ROUTE_SEO.length)
    expect(new Set(ROUTE_SEO.map((r) => r.description)).size).toBe(ROUTE_SEO.length)
  })
})

describe('meta tags', () => {
  it.each(ROUTE_SEO)('$path expone Open Graph y Twitter con URL absoluta', (route) => {
    expect(metaContent(route, 'og:title')).toBe(route.title)
    expect(metaContent(route, 'og:url')).toBe(`https://bingoo.app${route.path}`)
    expect(metaContent(route, 'og:image')).toMatch(/^https:\/\/bingoo\.app\/og\/.+\.png$/)
    expect(metaContent(route, 'og:image:width')).toBe('1200')
    expect(metaContent(route, 'og:image:height')).toBe('630')
    expect(metaContent(route, 'twitter:card')).toBe('summary_large_image')
    expect(metaContent(route, 'twitter:image')).toBe(metaContent(route, 'og:image'))
  })

  it.each(ROUTE_SEO)('$path se declara canónica de sí misma', (route) => {
    const canonical = buildLinkTags(route).find((link) => link.rel === 'canonical')
    expect(canonical?.href).toBe(`https://bingoo.app${route.path}`)
  })

  it('cada ruta apunta a una imagen OG distinta, salvo las que reutilizan la de la home a propósito', () => {
    // /terminos es una página legal, no algo pensado para compartirse: reutiliza
    // a propósito la imagen de la home en vez de generar una propia.
    const reutilizanLaDeLaHome = new Set(['/terminos'])
    const conImagenPropia = ROUTE_SEO.filter((r) => !reutilizanLaDeLaHome.has(r.path))
    expect(new Set(conImagenPropia.map((r) => r.image)).size).toBe(conImagenPropia.length)
    for (const path of reutilizanLaDeLaHome) {
      expect(getRouteSeo(path).image).toBe(getRouteSeo('/').image)
    }
  })
})

describe('JSON-LD', () => {
  it.each(ROUTE_SEO)('$path emite bloques válidos', (route) => {
    const blocks = jsonLdForRoute(route) as { '@type': string }[]
    expect(blocks.length).toBeGreaterThan(0)
    for (const block of blocks) {
      expect(block).toHaveProperty('@context', 'https://schema.org')
      expect(JSON.parse(JSON.stringify(block))).toEqual(block)
    }
    expect(blocks.map((b) => b['@type'])).toContain('BreadcrumbList')
    expect(blocks.map((b) => b['@type'])).toContain('FAQPage')
  })

  it('solo la home declara la ficha de la aplicación', () => {
    const types = (route: (typeof ROUTE_SEO)[number]) =>
      (jsonLdForRoute(route) as { '@type': string }[]).map((b) => b['@type'])
    expect(types(getRouteSeo('board'))).toContain('WebApplication')
    expect(types(getRouteSeo('generate'))).not.toContain('WebApplication')
  })

  it('escapa el cierre de script para no romper el HTML', () => {
    const head = renderHeadTags({
      ...getRouteSeo('board'),
      faq: [{ question: 'Cierra </script> antes de tiempo?', answer: 'No.' }],
    })
    expect(head).not.toContain('</script> antes')
    expect(head).toContain('\\u003c/script>')
    // Las etiquetas de cierre reales siguen presentes y bien formadas.
    expect(head.match(/<\/script>/g)?.length).toBe(
      head.match(/<script type="application\/ld\+json">/g)?.length,
    )
  })
})

describe('HTML prerenderizado', () => {
  it.each(ROUTE_SEO)('$path trae un h1 único y su texto', (route) => {
    const html = renderSeoContentHtml(route)
    expect(html).toContain(`<h1 class="mb-6 text-xl font-bold text-slate-200">${route.contentHeading}</h1>`)
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).toContain(route.faq[0]!.question)
  })

  it('el cuerpo estático enlaza a todas las rutas del sitio', () => {
    const body = renderPrerenderedBody(getRouteSeo('board'))
    for (const route of ROUTE_SEO) {
      expect(body).toContain(`href="${route.path}"`)
    }
    expect(body).toContain('aria-current="page"')
  })

  it('escapa el HTML del contenido', () => {
    const html = renderSeoContentHtml({
      ...getRouteSeo('board'),
      contentHeading: '<script>alert(1)</script>',
    })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })
})
