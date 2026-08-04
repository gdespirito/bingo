<script setup lang="ts">
import { computed } from 'vue'
import { getRouteSeo } from '@/seo/routes'
import { renderSeoContentHtml } from '@/seo/render'

/**
 * Texto indexable de cada ruta. Va debajo de la herramienta para no estorbar al
 * jugar, pero es contenido real y visible.
 *
 * El markup se genera con la misma función que usa el prerender de build, así
 * lo que ve un crawler es exactamente lo que ve el usuario. El HTML sale de
 * `ROUTE_SEO` (contenido propio, escapado en `renderSeoContentHtml`), nunca de
 * datos del usuario.
 */
const props = defineProps<{ routeName?: string }>()

const html = computed(() => renderSeoContentHtml(getRouteSeo(props.routeName)))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <section class="mt-16 border-t border-slate-800/70 pt-10 text-slate-400" v-html="html" />
</template>
