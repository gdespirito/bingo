<script setup lang="ts">
import { computed, ref } from 'vue'
import { useHead } from '@unhead/vue'
import { useAudioRecorder } from '@/composables/useAudioRecorder'
import { useVoiceLibrary } from '@/composables/useVoiceLibrary'
import { DRAFT_VOICE_ID } from '@/composables/voiceStorage'
import { IncompleteVoiceZipError } from '@/composables/voiceZip'

useHead({
  title: 'Graba el Audio para tu Bingo | Bingoo',
  meta: [
    { name: 'description', content: 'Graba tu propia voz llamando los 75 números del bingo y descárgalos como audio para usar en tus partidas.' },
    { property: 'og:title', content: 'Graba el Audio para tu Bingo | Bingoo' },
    { property: 'og:description', content: 'Graba tu propia voz llamando los 75 números del bingo y descárgalos como audio para usar en tus partidas.' },
    { property: 'og:url', content: 'https://bingoo.app/grabar' },
  ],
})
import { useBingoState } from '@/composables/useBingoState'

const { getLetterForNumber, getColorForNumber, columns } = useBingoState()
const {
  recordings,
  currentNumber,
  status,
  exportProgress,
  storageError,
  recordedCount,
  toggleRecording,
  goToNumber,
  playRecording,
  deleteRecording,
  exportZip,
} = useAudioRecorder()

const { localVoices, importZip, removeVoice, renameVoice } = useVoiceLibrary()

const fileInput = ref<HTMLInputElement | null>(null)
const importError = ref('')
const importName = ref('')

const draftVoice = computed(() => localVoices.value.find((v) => v.isDraft) ?? null)
const importedVoices = computed(() => localVoices.value.filter((v) => !v.isDraft))

function formatMissing(missing: number[]): string {
  const shown = missing.slice(0, 10).join(', ')
  return missing.length > 10 ? `${shown} y ${missing.length - 10} más` : shown
}

async function onFilePicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  importError.value = ''
  try {
    await importZip(file, importName.value.trim() || 'Voz importada')
    importName.value = ''
  } catch (e) {
    importError.value =
      e instanceof IncompleteVoiceZipError
        ? `Al ZIP le faltan los números: ${formatMissing(e.missing)}`
        : 'No se pudo leer el ZIP. ¿Seguro que es un archivo de voz del bingo?'
  }
}

async function onRenameDraft(event: Event) {
  const value = (event.target as HTMLInputElement).value.trim()
  if (value) await renameVoice(DRAFT_VOICE_ID, value)
}

async function onRenameVoice(voiceId: string, event: Event) {
  const value = (event.target as HTMLInputElement).value.trim()
  if (value) await renameVoice(voiceId, value)
}

function getNumbers(start: number, end: number): number[] {
  const nums: number[] = []
  for (let i = start; i <= end; i++) nums.push(i)
  return nums
}
</script>

<template>
  <div class="mx-auto max-w-[700px]">
    <!-- Current number display -->
    <div class="mb-5 flex flex-col items-center gap-2">
      <div
        class="flex h-28 w-28 items-center justify-center rounded-2xl text-5xl font-black text-white shadow-lg sm:h-32 sm:w-32 sm:text-6xl"
        :style="{ background: getColorForNumber(currentNumber), boxShadow: '0 0 40px ' + getColorForNumber(currentNumber) + '40' }"
      >
        {{ currentNumber }}
      </div>
      <div class="text-lg font-bold" :style="{ color: getColorForNumber(currentNumber) }">
        {{ getLetterForNumber(currentNumber) }}-{{ currentNumber }}
      </div>
      <div class="text-sm font-semibold text-slate-500">
        {{ recordedCount }} / 75 grabados
      </div>
    </div>

    <!-- Status bar -->
    <div
      class="mb-4 flex min-h-[42px] items-center justify-center gap-3 rounded-lg border-2 px-4 py-2 transition-all"
      :class="{
        'border-red-500 bg-[#2d1f1f] shadow-[0_0_20px_rgba(239,68,68,0.15)]': status === 'recording',
        'border-slate-800 bg-slate-900': status === 'idle',
        'border-blue-600 bg-slate-900': status === 'exporting',
      }"
    >
      <div v-if="status === 'recording'" class="flex items-center gap-2 text-sm font-semibold text-slate-300">
        <span class="inline-block h-3 w-3 animate-[pulse-record_1s_ease_infinite] rounded-full bg-red-500"></span>
        <span>Grabando... (presiona espacio para detener)</span>
      </div>
      <div v-else-if="status === 'exporting'" class="flex w-full flex-col items-center gap-1.5">
        <span class="text-sm font-semibold text-slate-300">Exportando...</span>
        <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            class="h-full rounded-full bg-blue-500 transition-all duration-200"
            :style="{ width: exportProgress + '%' }"
          ></div>
        </div>
      </div>
      <div v-else class="flex items-center gap-3">
        <div class="flex items-center gap-2 text-sm font-semibold text-slate-600">
          <span>Presiona <kbd class="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-500">espacio</kbd> para grabar</span>
        </div>
        <template v-if="recordings.has(currentNumber)">
          <span class="text-slate-700">|</span>
          <button
            class="cursor-pointer rounded-md border-none bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-400 transition-all hover:bg-slate-700 hover:text-slate-200"
            @click="playRecording(currentNumber)"
          >
            &#9654; Reproducir
          </button>
          <button
            class="cursor-pointer rounded-md border-none bg-slate-800 px-2.5 py-1 text-xs font-semibold text-red-400 transition-all hover:bg-red-900/50 hover:text-red-300"
            @click="deleteRecording(currentNumber)"
          >
            &#10005; Eliminar
          </button>
        </template>
      </div>
    </div>

    <p
      v-if="storageError"
      class="mb-3 rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-center text-xs text-red-300"
    >
      {{ storageError }}
    </p>

    <!-- Progress grid -->
    <div class="mb-4 grid grid-cols-5 gap-1 sm:gap-1.5">
      <div v-for="col in columns" :key="col.letter" class="flex flex-col gap-0.5 sm:gap-1">
        <div
          class="rounded-md py-1.5 text-center text-lg font-black text-white tracking-wide sm:rounded-lg sm:text-xl"
          :style="{ background: col.color }"
        >
          {{ col.letter }}
        </div>
        <button
          v-for="num in getNumbers(col.start, col.end)"
          :key="num"
          class="cursor-pointer select-none rounded-md border-2 py-1 text-center text-xs font-semibold transition-all sm:rounded-lg sm:py-1.5 sm:text-sm [-webkit-tap-highlight-color:transparent]"
          :class="[
            recordings.has(num)
              ? 'border-transparent text-white font-bold shadow-sm'
              : 'border-slate-800 bg-slate-900 text-slate-600',
            currentNumber === num && 'ring-2 ring-white ring-offset-1 ring-offset-slate-950',
          ]"
          :style="recordings.has(num) ? { background: col.color } : {}"
          @click="goToNumber(num)"
        >
          {{ num }}
        </button>
      </div>
    </div>

    <!-- Export button -->
    <div class="flex justify-center">
      <button
        class="cursor-pointer rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 px-6 py-3 text-base font-extrabold text-white shadow-lg transition-all hover:scale-105 hover:shadow-indigo-600/30 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="recordedCount === 0 || status === 'exporting' || status === 'recording'"
        @click="exportZip()"
      >
        Exportar ZIP ({{ recordedCount }}/75)
      </button>
    </div>

    <!-- Nombre del borrador -->
    <div v-if="draftVoice" class="mt-4 flex flex-col items-center gap-1">
      <label class="text-xs font-semibold text-slate-500">Nombre de tu voz</label>
      <input
        class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-center text-sm text-slate-200 outline-none focus:border-slate-500"
        :value="draftVoice.name"
        placeholder="Mi voz"
        @blur="onRenameDraft"
      />
    </div>

    <p class="mt-3 text-center text-xs text-slate-600">
      Guarda el ZIP para respaldar tu voz o importarla en otro dispositivo.
    </p>

    <!-- Importar -->
    <div class="mt-6 border-t border-slate-800 pt-5">
      <div class="flex flex-col items-center gap-2">
        <input
          v-model="importName"
          class="w-48 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-center text-sm text-slate-200 outline-none focus:border-slate-500"
          placeholder="Nombre de la voz"
        />
        <button
          class="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-300 transition-all hover:border-slate-600 hover:text-white"
          @click="fileInput?.click()"
        >
          Importar ZIP
        </button>
        <input ref="fileInput" type="file" accept=".zip" class="hidden" @change="onFilePicked" />
        <p v-if="importError" class="max-w-md text-center text-xs text-red-400">{{ importError }}</p>
      </div>

      <div v-if="importedVoices.length" class="mt-5">
        <h2 class="mb-2 text-center text-xs font-bold tracking-wide text-slate-500 uppercase">Mis voces</h2>
        <ul class="mx-auto flex max-w-sm flex-col gap-1.5">
          <li
            v-for="voice in importedVoices"
            :key="voice.id"
            class="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2"
          >
            <input
              class="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-slate-300 outline-none focus:border-slate-600 focus:bg-slate-800"
              :value="voice.name"
              @blur="onRenameVoice(voice.id, $event)"
            />
            <span class="flex items-center gap-3">
              <span class="text-xs text-slate-600">{{ voice.count }}/75</span>
              <button
                class="cursor-pointer text-xs font-semibold text-red-400 transition-colors hover:text-red-300"
                :aria-label="`Eliminar ${voice.name}`"
                @click="removeVoice(voice.id)"
              >
                Eliminar
              </button>
            </span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>
