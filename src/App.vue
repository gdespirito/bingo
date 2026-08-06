<script setup lang="ts">
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { useBingoState } from '@/composables/useBingoState'
import { track } from '@/analytics'
import { useRouteSeo } from '@/seo/useRouteSeo'
import SeoContent from '@/components/SeoContent.vue'
import type { GameMode } from '@/composables/useBingoState'

const route = useRoute()
const { activeGameMode, gameModes, setGameMode } = useBingoState()

// Una sola fuente de metadata para todas las rutas: así ninguna vista nueva
// queda sin title, canonical, Open Graph ni JSON-LD.
useRouteSeo(() => route.name as string | undefined)

const copied = ref(false)

function onSetGameMode(mode: GameMode) {
  if (mode !== activeGameMode.value) track('modo_juego_cambiado', { modo: mode })
  setGameMode(mode)
}

async function share() {
  const text = '¡Juega al bingo gratis con esta herramienta! 🎱'
  const url = 'https://bingoo.app'
  const shareData = { title: 'Bingoo', text, url }

  // Share sheet nativo (mobile y algunos desktops): solo si el dispositivo lo soporta de verdad.
  if (typeof navigator.canShare === 'function' && navigator.canShare(shareData)) {
    try {
      await navigator.share(shareData)
      track('app_compartida', { metodo: 'nativo' })
    } catch (err) {
      // El usuario canceló el share sheet: no es un error.
      if ((err as Error)?.name !== 'AbortError') {
        window.open(`https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`, '_blank')
        track('app_compartida', { metodo: 'whatsapp' })
      }
    }
    return
  }

  // Desktop: copiar el link con feedback visual, con fallback a WhatsApp.
  try {
    await navigator.clipboard.writeText(`${text} ${url}`)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
    track('app_compartida', { metodo: 'copiado' })
  } catch {
    window.open(`https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`, '_blank')
    track('app_compartida', { metodo: 'whatsapp' })
  }
}
</script>

<template>
  <div class="mx-auto max-w-[900px] p-2 sm:p-4 font-[Inter,system-ui,sans-serif]">
    <header class="mb-6 text-center">
      <div class="relative mb-3 flex items-center justify-center">
        <!-- Logo de marca: el `h1` de cada página vive en su bloque de contenido,
             que sí es único por ruta. -->
        <div class="text-4xl font-black tracking-[0.3em] sm:text-5xl">
          <router-link
            to="/"
            aria-label="Bingoo — inicio"
            class="bg-gradient-to-br from-[#e74c3c] via-[#2ecc71] to-[#9b59b6] bg-clip-text text-transparent no-underline"
          >
            BINGO
          </router-link>
        </div>
        <button
          type="button"
          aria-label="Compartir Bingoo"
          class="absolute right-0 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all"
          :class="copied
            ? 'bg-emerald-600 text-white'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'"
          @click="share"
        >
          <svg v-if="copied" xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
          <svg v-else xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
            <polyline points="16 6 12 2 8 6"/>
            <line x1="12" y1="2" x2="12" y2="15"/>
          </svg>
          {{ copied ? '¡Copiado!' : 'Compartir' }}
        </button>
      </div>

      <nav aria-label="Secciones de Bingoo" class="inline-flex gap-1.5 rounded-xl bg-slate-900 p-1">
        <router-link
          to="/"
          class="rounded-lg px-5 py-2 text-sm font-semibold text-slate-500 transition-all hover:text-slate-300"
          :class="route.name === 'board' && '!bg-slate-800 !text-slate-100'"
        >
          Tablero
        </router-link>
        <router-link
          to="/cartones"
          class="rounded-lg px-5 py-2 text-sm font-semibold text-slate-500 transition-all hover:text-slate-300"
          :class="route.name === 'cards' && '!bg-slate-800 !text-slate-100'"
        >
          Mis Cartones
        </router-link>
        <router-link
          to="/grabar"
          class="rounded-lg px-5 py-2 text-sm font-semibold text-slate-500 transition-all hover:text-slate-300"
          :class="route.name === 'record' && '!bg-slate-800 !text-slate-100'"
        >
          Grabar Audio
        </router-link>
        <router-link
          to="/generar"
          class="rounded-lg px-5 py-2 text-sm font-semibold text-slate-500 transition-all hover:text-slate-300"
          :class="route.name === 'generate' && '!bg-slate-800 !text-slate-100'"
        >
          Generar Cartones
        </router-link>
      </nav>

      <p class="mt-2 text-[0.7rem] text-slate-600">
        <a
          href="https://kilden.io"
          target="_blank"
          rel="noopener"
          class="font-semibold text-slate-500 transition-colors hover:text-slate-400"
        >
          Web analytics por Kilden
        </a>
      </p>

      <div v-if="route.name === 'cards'" class="mt-3.5 flex flex-col items-center gap-1.5">
        <span class="text-[0.7rem] font-semibold uppercase tracking-wider text-slate-600">
          Modo de juego
        </span>
        <div class="inline-flex gap-1 rounded-xl bg-slate-900 p-1">
          <button
            v-for="mode in gameModes"
            :key="mode.id"
            class="flex cursor-pointer items-center gap-1 rounded-lg border-none bg-transparent px-3 py-1.5 text-sm font-semibold text-slate-600 transition-all hover:text-slate-500"
            :class="activeGameMode === mode.id && '!bg-slate-800 !text-slate-100'"
            @click="onSetGameMode(mode.id)"
          >
            <span class="text-base">{{ mode.icon }}</span>
            <span class="text-xs">{{ mode.label }}</span>
          </button>
        </div>
      </div>
    </header>

    <main>
      <router-view />
      <SeoContent :route-name="(route.name as string)" />
    </main>

    <footer class="mt-12 border-t border-slate-800/70 pt-6 pb-8 text-center text-xs text-slate-600">
      <nav aria-label="Enlaces del pie" class="mb-3 flex flex-wrap justify-center gap-x-4 gap-y-1">
        <router-link to="/" class="transition-colors hover:text-slate-400">Bingo online</router-link>
        <router-link to="/generar" class="transition-colors hover:text-slate-400">
          Cartones para imprimir
        </router-link>
        <router-link to="/cartones" class="transition-colors hover:text-slate-400">
          Mis cartones
        </router-link>
        <router-link to="/grabar" class="transition-colors hover:text-slate-400">
          Grabar audio
        </router-link>
        <router-link to="/terminos" class="transition-colors hover:text-slate-400">
          Términos de las voces
        </router-link>
      </nav>
      <p>Bingoo — tablero de bingo online gratis, sin registro y en español.</p>
    </footer>
  </div>
</template>
