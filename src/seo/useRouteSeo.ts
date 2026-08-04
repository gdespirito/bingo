import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useHead } from '@unhead/vue'
import { getRouteSeo, jsonLdForRoute } from './routes'
import { buildLinkTags, buildMetaTags } from './meta'

/**
 * Mantiene el `<head>` sincronizado con la ruta activa: title, canonical,
 * hreflang, Open Graph, Twitter Card y los bloques JSON-LD que correspondan.
 *
 * El HTML prerenderizado en build ya trae estas mismas etiquetas para los
 * crawlers que no ejecutan JavaScript (WhatsApp, Facebook, X); esto se encarga
 * de corregirlas cuando el usuario navega dentro de la SPA.
 */
export function useRouteSeo(routeName: MaybeRefOrGetter<string | undefined>) {
  const seo = computed(() => getRouteSeo(toValue(routeName)))

  useHead({
    title: () => seo.value.title,
    link: computed(() => buildLinkTags(seo.value)),
    meta: computed(() => buildMetaTags(seo.value)),
    script: computed(() =>
      jsonLdForRoute(seo.value).map((block) => ({
        type: 'application/ld+json',
        innerHTML: JSON.stringify(block),
      })),
    ),
  })

  return seo
}
