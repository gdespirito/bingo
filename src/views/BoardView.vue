<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'

import { useBingoState } from '@/composables/useBingoState'
import { useBingoAudio } from '@/composables/useBingoAudio'
import { useSpeechRecognition } from '@/composables/useSpeechRecognition'
import { track } from '@/analytics'
import HistoryPanel from '@/components/HistoryPanel.vue'

const {
  calledNumbers,
  lastCalled,
  history,
  totalCalled,
  toggleNumber,
  resetBoard,
  undoLastCalled,
  columns,
  getLetterForNumber,
  getColorForNumber,
} = useBingoState()

const {
  soundEnabled,
  selectedSpeakerId,
  speakers,
  isPreloading,
  preloadProgress,
  toggleSound,
  setSpeaker,
  playNumber,
} = useBingoAudio()

function getNumbers(start: number, end: number): number[] {
  const nums: number[] = []
  for (let i = start; i <= end; i++) nums.push(i)
  return nums
}

const { speechStatus, speechText, recognizedNum, stopListening } = useSpeechRecognition((num) => {
  if (!calledNumbers.value.has(num)) {
    toggleNumber(num)
    playNumber(num)
    track('numero_sacado', {
      numero: num,
      columna: getLetterForNumber(num),
      metodo: 'voz',
      total_llamados: totalCalled.value,
    })
  }
})

// ── Board cell animation ──
const justToggled = ref<number | null>(null)
let toggleTimer: ReturnType<typeof setTimeout> | null = null

function onToggle(num: number) {
  const wasUncalled = !calledNumbers.value.has(num)
  toggleNumber(num)
  if (wasUncalled) {
    playNumber(num)
    track('numero_sacado', {
      numero: num,
      columna: getLetterForNumber(num),
      metodo: 'manual',
      total_llamados: totalCalled.value,
    })
  } else {
    // `origen` distingue el error puntual del barrido para limpiar el tablero:
    // sin él, los dos casos se ven iguales en analítica.
    track('numero_desmarcado', {
      numero: num,
      columna: getLetterForNumber(num),
      origen: 'celda',
      total_llamados: totalCalled.value,
    })
  }
  justToggled.value = num
  if (toggleTimer) clearTimeout(toggleTimer)
  toggleTimer = setTimeout(() => { justToggled.value = null }, 400)
}

// ── Random number generator ──
const randomResult = ref<number | null>(null)
const randomAnimating = ref(false)
const randomKey = ref(0)

// ── Deshacer y reinicio ──
// La analítica mostró partidas enteras desmarcadas número por número: el
// reinicio no se encontraba y no había forma de corregir el último cantado.
function onUndo() {
  const undone = undoLastCalled()
  if (undone === null) return
  track('numero_desmarcado', {
    numero: undone,
    columna: getLetterForNumber(undone),
    origen: 'deshacer',
    total_llamados: totalCalled.value,
  })
}

const confirmingReset = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | null = null

function onReset() {
  // Dos toques en vez de `confirm()`: el diálogo nativo interrumpe la partida
  // y en móvil tapa el tablero completo.
  if (!confirmingReset.value) {
    confirmingReset.value = true
    if (resetTimer) clearTimeout(resetTimer)
    resetTimer = setTimeout(() => { confirmingReset.value = false }, 4000)
    return
  }
  if (resetTimer) clearTimeout(resetTimer)
  confirmingReset.value = false
  track('tablero_reiniciado', { total_llamados: totalCalled.value })
  resetBoard()
}

// ── Modo proyección ──
// El uso real es una pantalla que varios miran de lejos, así que este modo
// deja el número actual y los últimos cantados, sin nada más alrededor.
const projecting = ref(false)

function toggleProjection() {
  projecting.value = !projecting.value
  track(projecting.value ? 'proyeccion_activada' : 'proyeccion_desactivada', {
    total_llamados: totalCalled.value,
  })
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && projecting.value) toggleProjection()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  if (resetTimer) clearTimeout(resetTimer)
})

function drawRandomNumber() {
  const available: number[] = []
  for (let i = 1; i <= 75; i++) {
    if (!calledNumbers.value.has(i)) available.push(i)
  }
  if (available.length === 0) return
  randomAnimating.value = true
  randomResult.value = null
  const chosen = available[Math.floor(Math.random() * available.length)]!
  setTimeout(() => {
    randomResult.value = chosen
    randomKey.value++
    toggleNumber(chosen)
    playNumber(chosen)
    track('numero_sacado', {
      numero: chosen,
      columna: getLetterForNumber(chosen),
      metodo: 'aleatorio',
      total_llamados: totalCalled.value,
    })
    randomAnimating.value = false
    setTimeout(() => { randomResult.value = null }, 1800)
  }, 300)
}
</script>

<template>
  <div class="mx-auto max-w-[700px]">
    <!-- Hero Zone -->
    <div class="mb-4 rounded-2xl border-2 border-slate-800 bg-slate-900/80 px-4 py-5 sm:px-6">
      <!-- Last called + Counter -->
      <div class="mb-4 flex items-center justify-center gap-6">
        <div class="flex items-center gap-3">
          <span
            v-if="lastCalled"
            class="min-w-[90px] animate-[pop-in_0.3s_ease] rounded-xl px-5 py-2 text-center text-2xl font-black text-white shadow-lg sm:text-3xl"
            :style="{ background: getColorForNumber(lastCalled), boxShadow: '0 0 24px ' + getColorForNumber(lastCalled) + '50' }"
          >
            {{ getLetterForNumber(lastCalled) }}-{{ lastCalled }}
          </span>
          <span v-else class="min-w-[90px] rounded-xl bg-slate-800 px-5 py-2 text-center text-2xl font-black text-slate-700 sm:text-3xl">
            --
          </span>
        </div>
        <div class="flex flex-col items-center">
          <span class="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-500">Llamados</span>
          <span class="text-lg font-bold text-slate-300">{{ totalCalled }}<span class="text-slate-600">/75</span></span>
        </div>
        <button
          v-if="lastCalled"
          type="button"
          title="Deshacer el último número cantado"
          class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 transition-all hover:border-amber-600 hover:bg-amber-600/15 hover:text-amber-300 active:scale-95"
          @click="onUndo"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 14 4 9l5-5"/>
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>
          </svg>
          Deshacer
        </button>
      </div>

      <!-- Primary CTA -->
      <div class="mb-4 flex justify-center">
        <button
          class="w-full max-w-xs cursor-pointer rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-6 py-3 text-base font-extrabold text-white shadow-lg transition-all hover:scale-105 hover:shadow-orange-600/30 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="totalCalled >= 75 || randomAnimating"
          @click="drawRandomNumber"
        >
          <span v-if="randomAnimating" class="inline-flex items-center gap-2">
            <span class="inline-block h-4 w-4 animate-[spin_0.5s_linear_infinite] rounded-full border-2 border-white/30 border-t-white"></span>
            Sacando...
          </span>
          <span v-else>&#127922; Sacar número</span>
        </button>
      </div>

      <!-- Mic bar (compact) -->
      <div
        class="flex min-h-[36px] items-center justify-center rounded-lg border-2 px-3 py-1.5 transition-all"
        :class="{
          'border-green-500 bg-[#1e3a2f] shadow-[0_0_20px_rgba(34,197,94,0.15)]': speechStatus === 'listening',
          'border-blue-600 bg-slate-900': speechStatus === 'success',
          'border-red-600 bg-[#2d1f1f]': speechStatus === 'error',
          'border-slate-800 bg-slate-800/50': speechStatus === 'idle',
        }"
      >
        <div v-if="speechStatus === 'listening'" class="flex items-center gap-2 text-sm font-semibold text-slate-300">
          <span class="animate-[pulse-mic_1s_ease_infinite] text-lg">&#127908;</span>
          <span>Escuchando...</span>
          <button
            class="ml-2 cursor-pointer rounded-md border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-slate-400 transition-colors hover:border-red-600 hover:bg-red-600/20 hover:text-red-400"
            @click="stopListening"
          >
            Cancelar
          </button>
        </div>
        <div v-else-if="speechStatus === 'success'" class="flex items-center gap-2 text-sm font-semibold text-slate-300">
          <span class="text-lg">&#9989;</span>
          <span>"{{ speechText }}" &rarr; <strong>{{ recognizedNum }}</strong></span>
        </div>
        <div v-else-if="speechStatus === 'error'" class="flex items-center gap-2 text-sm font-semibold text-slate-300">
          <span class="text-lg">&#10060;</span>
          <span>{{ speechText || 'No reconocido' }} &mdash; intenta de nuevo</span>
        </div>
        <div v-else class="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <span class="text-base">&#127908;</span>
          <span>Presiona <kbd class="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[0.65rem] font-bold text-slate-500">espacio</kbd> para dictar</span>
        </div>
      </div>
    </div>

    <!-- Floating random result overlay -->
    <Teleport to="body">
      <div
        v-if="randomResult !== null"
        :key="randomKey"
        class="pointer-events-none fixed inset-0 z-50 flex items-center justify-center animate-[float-reveal_1.8s_cubic-bezier(0.34,1.56,0.64,1)_forwards]"
      >
        <span
          class="rounded-2xl px-8 py-4 text-5xl font-black text-white sm:text-6xl"
          :style="{ background: getColorForNumber(randomResult), boxShadow: '0 0 60px ' + getColorForNumber(randomResult) + '80, 0 0 120px ' + getColorForNumber(randomResult) + '30' }"
        >
          {{ getLetterForNumber(randomResult) }}-{{ randomResult }}
        </span>
      </div>
    </Teleport>

    <!-- Audio Settings + Reset -->
    <div class="mb-4 flex flex-wrap items-center justify-center gap-3 text-sm">
      <label class="flex cursor-pointer items-center gap-2" @click.prevent="toggleSound">
        <span class="text-sm" :class="soundEnabled ? 'text-emerald-400' : 'text-slate-500'">🔊</span>
        <span
          class="relative inline-block h-5 w-9 rounded-full transition-colors"
          :class="soundEnabled ? 'bg-emerald-600' : 'bg-slate-700'"
        >
          <span
            class="absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform"
            :class="soundEnabled ? 'translate-x-4' : 'translate-x-0'"
          />
        </span>
      </label>
      <template v-if="soundEnabled">
        <select
          class="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-slate-400 transition-all hover:border-slate-600"
          :value="selectedSpeakerId"
          @change="setSpeaker(($event.target as HTMLSelectElement).value)"
        >
          <optgroup label="Voces de la app">
            <option v-for="s in speakers.filter((v) => v.kind === 'remote')" :key="s.id" :value="s.id">
              {{ s.name }}
            </option>
          </optgroup>
          <optgroup v-if="speakers.some((v) => v.kind === 'local')" label="Mis voces">
            <option v-for="s in speakers.filter((v) => v.kind === 'local')" :key="s.id" :value="s.id">
              {{ s.name }}
            </option>
          </optgroup>
        </select>
        <button
          v-if="lastCalled"
          class="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-400 transition-all hover:border-slate-600 hover:text-slate-300"
          @click="playNumber(lastCalled!)"
        >
          🔁 Repetir
        </button>
        <span v-if="isPreloading" class="text-[0.65rem] text-slate-500">{{ preloadProgress }}/75</span>
      </template>
      <span class="mx-1 hidden h-4 w-px bg-slate-700 sm:inline-block"></span>
      <button
        type="button"
        class="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-400 transition-all hover:border-slate-600 hover:text-slate-200"
        @click="toggleProjection"
      >
        📺 Proyectar
      </button>
      <button
        type="button"
        :title="confirmingReset ? 'Toca de nuevo para borrar todos los números' : 'Borra todos los números cantados'"
        class="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all"
        :class="confirmingReset
          ? 'border-red-500 bg-red-600 text-white'
          : 'border-slate-700 bg-slate-800 text-slate-400 hover:border-red-600 hover:bg-red-600/15 hover:text-red-300'"
        @click="onReset"
      >
        {{ confirmingReset ? '¿Seguro? Toca otra vez' : '🗑️ Reiniciar' }}
      </button>
    </div>

    <!-- Board + History -->
    <div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
      <!-- Board grid -->
      <div class="grid w-full grid-cols-5 gap-1 sm:min-w-0 sm:flex-1 sm:gap-1.5">
        <div v-for="col in columns" :key="col.letter" class="flex flex-col gap-0.5 sm:gap-1">
          <div
            class="rounded-md sm:rounded-lg py-1.5 sm:py-2 text-center text-xl sm:text-2xl font-black text-white tracking-wide"
            :style="{ background: col.color }"
          >
            {{ col.letter }}
          </div>
          <button
            v-for="num in getNumbers(col.start, col.end)"
            :key="num"
            class="cursor-pointer select-none rounded-md sm:rounded-lg border-2 py-1.5 sm:py-2 text-center text-sm sm:text-base font-semibold transition-all [-webkit-tap-highlight-color:transparent]"
            :class="[
              calledNumbers.has(num)
                ? 'border-transparent text-white font-bold shadow-md hover:opacity-85 hover:scale-105'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:bg-slate-800/60 hover:scale-105',
              justToggled === num && calledNumbers.has(num) && 'animate-[mark-pop_0.25s_ease-out]',
              justToggled === num && !calledNumbers.has(num) && 'animate-[unmark-shrink_0.2s_ease]',
            ]"
            :style="calledNumbers.has(num) ? { background: col.color } : {}"
            @click="onToggle(num)"
          >
            {{ num }}
          </button>
        </div>
      </div>

      <HistoryPanel :history="history" />
    </div>

    <!-- Modo proyección: pantalla que el resto de la mesa mira de lejos. -->
    <Teleport to="body">
      <div
        v-if="projecting"
        class="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-[4vh] bg-slate-950 px-[4vw] py-[4vh]"
      >
        <button
          type="button"
          aria-label="Salir del modo proyección"
          class="absolute right-4 top-4 cursor-pointer rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-500 transition-colors hover:border-slate-700 hover:text-slate-300"
          @click="toggleProjection"
        >
          Salir (Esc)
        </button>

        <!-- Número actual: la única cosa que se tiene que leer desde el fondo. -->
        <div
          v-if="lastCalled"
          :key="lastCalled"
          class="animate-[pop-in_0.3s_ease] rounded-[3vw] px-[6vw] py-[2vh] text-center font-black leading-none text-white"
          :style="{
            background: getColorForNumber(lastCalled),
            boxShadow: '0 0 8vh ' + getColorForNumber(lastCalled) + '55',
            fontSize: 'clamp(5rem, 26vh, 22rem)',
          }"
        >
          {{ getLetterForNumber(lastCalled) }}-{{ lastCalled }}
        </div>
        <div v-else class="text-center font-black leading-none text-slate-800" style="font-size: clamp(4rem, 20vh, 16rem)">
          --
        </div>

        <!-- Últimos cantados, para quien se perdió uno. -->
        <div v-if="history.length > 1" class="flex flex-wrap items-center justify-center gap-[1.2vw]">
          <span
            v-for="num in history.slice(-6, -1).reverse()"
            :key="num"
            class="rounded-[1vw] px-[1.6vw] py-[0.6vh] font-black text-white/90"
            :style="{ background: getColorForNumber(num) + 'cc', fontSize: 'clamp(1.5rem, 6vh, 4.5rem)' }"
          >
            {{ getLetterForNumber(num) }}-{{ num }}
          </span>
        </div>

        <p class="font-semibold tracking-wider text-slate-600" style="font-size: clamp(0.9rem, 3vh, 2rem)">
          {{ totalCalled }} de 75 · bingoo.app
        </p>
      </div>
    </Teleport>
  </div>
</template>
