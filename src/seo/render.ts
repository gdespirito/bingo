import { ROUTE_SEO, type RouteSeo } from './routes'

/**
 * Genera el HTML del bloque de contenido indexable. Lo usan dos consumidores:
 * `SeoContent.vue` en runtime y el plugin de build que prerenderiza cada ruta.
 * Al compartir la función, el HTML que ve un crawler y el que ve el usuario no
 * pueden divergir.
 *
 * El contenido viene de `ROUTE_SEO`, que escribimos nosotros, pero igual se
 * escapa: así nadie introduce markup por accidente al editar un texto.
 */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function renderSeoContentHtml(route: RouteSeo): string {
  const sections = route.sections
    .map(
      (section) => `<article>
<h2 class="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-300">${escapeHtml(section.heading)}</h2>
${section.paragraphs
  .map((p) => `<p class="mb-2 text-sm leading-relaxed">${escapeHtml(p)}</p>`)
  .join('\n')}
</article>`,
    )
    .join('\n')

  const howTo = route.howTo
    ? `<h2 class="mt-10 mb-3 text-sm font-semibold uppercase tracking-wider text-slate-300">${escapeHtml(route.howTo.name)}</h2>
<ol class="grid gap-3 sm:grid-cols-2">
${route.howTo.steps
  .map(
    (step, index) => `<li class="rounded-lg bg-slate-900/60 p-3">
<span class="mb-1 block text-xs font-bold text-slate-500">Paso ${index + 1}</span>
<strong class="block text-sm text-slate-300">${escapeHtml(step.name)}</strong>
<span class="text-sm leading-relaxed">${escapeHtml(step.text)}</span>
</li>`,
  )
  .join('\n')}
</ol>`
    : ''

  const faq = route.faq.length
    ? `<h2 class="mt-10 mb-3 text-sm font-semibold uppercase tracking-wider text-slate-300">Preguntas frecuentes</h2>
<div class="grid gap-2">
${route.faq
  .map(
    (entry) => `<details class="rounded-lg bg-slate-900/60 px-4 py-3">
<summary class="cursor-pointer text-sm font-semibold text-slate-300">${escapeHtml(entry.question)}</summary>
<p class="mt-2 text-sm leading-relaxed">${escapeHtml(entry.answer)}</p>
</details>`,
  )
  .join('\n')}
</div>`
    : ''

  return `<h1 class="mb-6 text-xl font-bold text-slate-200">${escapeHtml(route.contentHeading)}</h1>
<div class="grid gap-8 sm:grid-cols-2">
${sections}
</div>
${howTo}
${faq}`
}

/**
 * Cuerpo que el plugin de build deja dentro de `#app`. Vue lo reemplaza al
 * montar, pero mientras tanto los crawlers que no ejecutan JavaScript ya tienen
 * el encabezado, el texto de la ruta y los enlaces internos del sitio.
 */
export function renderPrerenderedBody(route: RouteSeo): string {
  const nav = ROUTE_SEO.map(
    (entry) =>
      `<a href="${entry.path}"${entry.path === route.path ? ' aria-current="page"' : ''}>${escapeHtml(entry.breadcrumb)}</a>`,
  ).join('\n')

  return `<div class="mx-auto max-w-[900px] p-2 sm:p-4">
<header>
<div class="text-4xl font-black tracking-[0.3em] sm:text-5xl"><a href="/" class="bg-gradient-to-br from-[#e74c3c] via-[#2ecc71] to-[#9b59b6] bg-clip-text text-transparent no-underline">BINGO</a></div>
<nav aria-label="Secciones de Bingoo" class="inline-flex gap-1.5 rounded-xl bg-slate-900 p-1 text-sm font-semibold text-slate-500">
${nav}
</nav>
</header>
<main>
<section class="mt-16 border-t border-slate-800/70 pt-10 text-slate-400">
${renderSeoContentHtml(route)}
</section>
</main>
</div>`
}
