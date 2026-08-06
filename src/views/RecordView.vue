<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAudioRecorder } from '@/composables/useAudioRecorder'
import { useVoiceLibrary, DRAFT_DEFAULT_NAME } from '@/composables/useVoiceLibrary'
import { useVoiceSubmission } from '@/composables/useVoiceSubmission'
import { DRAFT_VOICE_ID } from '@/composables/voiceStorage'
import { IncompleteVoiceZipError, TOTAL_NUMBERS } from '@/composables/voiceZip'
import { apiUrl } from '@/composables/apiConfig'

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
const {
  status: submitStatus,
  errorMessage: submitError,
  submit: submitVoice,
  reset: resetSubmission,
} = useVoiceSubmission()

// Sin VITE_API_URL no hay backend al que enviarle nada (ver apiConfig.ts):
// se oculta el bloque entero en vez de dejar que la persona arme un ZIP
// completo para terminar viendo "revisa tu conexión", que culpa al usuario
// de un backend que ni siquiera está desplegado.
const apiAvailable = Boolean(apiUrl())

// `status`/`errorMessage` son singletons de módulo (useVoiceSubmission no
// tiene estado por componente): sin este reset, salir de /grabar y volver
// mostraba el cartel de "gracias" de un envío de una visita anterior.
onMounted(() => {
  resetSubmission()
})

const fileInput = ref<HTMLInputElement | null>(null)
const importError = ref('')
const importName = ref('')
// Importar 75 clips toma segundos: sin este flag el botón sigue habilitado,
// un segundo clic dispara importZip() de nuevo (genera un id nuevo por
// llamada) y quedan dos voces duplicadas con el mismo nombre.
const isImporting = ref(false)

const draftVoice = computed(() => localVoices.value.find((v) => v.isDraft) ?? null)
const importedVoices = computed(() => localVoices.value.filter((v) => !v.isDraft))

// Precargado con el nombre del borrador apenas está disponible, pero editable
// después: el watch solo lo completa mientras sigue vacío, para no pisar lo
// que la persona ya haya escrito si el nombre del borrador cambia después.
const submitName = ref('')
const submitEmail = ref('')
const termsAccepted = ref(false)
watch(
  () => draftVoice.value?.name,
  (name) => {
    if (name && !submitName.value) submitName.value = name
  },
  { immediate: true },
)

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Precargar submitName con el nombre del borrador (arriba) es cómodo, pero
// el borrador por defecto se llama "Mi voz": sin esta validación, quien no
// se da cuenta de renombrarlo termina publicando una voz llamada "Mi voz"
// para todos, con slug "mi-voz".
const isSubmitNameDefault = computed(() => submitName.value.trim() === DRAFT_DEFAULT_NAME)
const isSubmitNameValid = computed(
  () => submitName.value.trim().length >= 2 && !isSubmitNameDefault.value,
)
const isSubmitEmailValid = computed(() => EMAIL_PATTERN.test(submitEmail.value.trim()))

const canSubmitVoice = computed(
  () =>
    // 'sent' queda afuera a propósito: sin esto, tras un envío exitoso el
    // botón volvía a habilitarse y un segundo clic mandaba la misma voz de
    // nuevo. La plantilla igual reemplaza el formulario entero por el
    // agradecimiento en ese estado, pero se mantiene acá también como
    // segunda barrera.
    submitStatus.value !== 'sending' &&
    submitStatus.value !== 'sent' &&
    termsAccepted.value &&
    isSubmitNameValid.value &&
    isSubmitEmailValid.value,
)

function onSubmitVoice() {
  if (!draftVoice.value || !canSubmitVoice.value) return
  void submitVoice(submitName.value.trim(), submitEmail.value.trim(), draftVoice.value.id)
}

function formatMissing(missing: number[]): string {
  const shown = missing.slice(0, 10).join(', ')
  return missing.length > 10 ? `${shown} y ${missing.length - 10} más` : shown
}

// En Chrome, cuando IndexedDB no puede escribir más, la transacción aborta
// con un DOMException llamado 'QuotaExceededError'. Sin distinguirlo del
// resto, un ZIP perfectamente válido que no entra por falta de espacio
// terminaba mostrando "¿Seguro que es un archivo de voz del bingo?", que es
// el mensaje equivocado.
function isQuotaError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'QuotaExceededError'
}

async function onFilePicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || isImporting.value) return

  importError.value = ''
  isImporting.value = true
  try {
    await importZip(file, importName.value.trim() || 'Voz importada')
    importName.value = ''
  } catch (e) {
    if (e instanceof IncompleteVoiceZipError) {
      importError.value =
        e.missing.length === TOTAL_NUMBERS
          ? 'Ese ZIP no tiene ningún audio del bingo. ¿Seguro que es el archivo correcto?'
          : `Al ZIP le faltan los números: ${formatMissing(e.missing)}`
    } else if (isQuotaError(e)) {
      importError.value =
        'No hay espacio suficiente para guardar esta voz. Libera espacio o elimina alguna voz guardada.'
    } else {
      importError.value = 'No se pudo leer el ZIP. ¿Seguro que es un archivo de voz del bingo?'
    }
  } finally {
    isImporting.value = false
  }
}

function onRenameDraft(event: Event) {
  const input = event.target as HTMLInputElement
  const value = input.value.trim()
  if (value) {
    void renameVoice(DRAFT_VOICE_ID, value)
  } else {
    // Sin esto, el input queda en blanco en el DOM (el :value de Vue no lo
    // revierte porque el nombre almacenado no cambió) y el usuario cree que
    // borró el nombre.
    input.value = draftVoice.value?.name ?? ''
  }
}

function onRenameVoice(voiceId: string, event: Event) {
  const input = event.target as HTMLInputElement
  const value = input.value.trim()
  if (value) {
    void renameVoice(voiceId, value)
  } else {
    input.value = importedVoices.value.find((v) => v.id === voiceId)?.name ?? ''
  }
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
          class="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-300 transition-all hover:border-slate-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="isImporting"
          @click="fileInput?.click()"
        >
          {{ isImporting ? 'Importando...' : 'Importar ZIP' }}
        </button>
        <input ref="fileInput" type="file" accept=".zip" class="hidden" :disabled="isImporting" @change="onFilePicked" />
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
              :aria-label="`Nombre de ${voice.name}`"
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

    <!-- Enviar la voz para publicarla. Sin backend desplegado (VITE_API_URL
         vacía) el bloque entero no se muestra: ver el comentario de
         apiAvailable más arriba. -->
    <div v-if="draftVoice?.complete && apiAvailable" class="mt-6 border-t border-slate-800 pt-5">
      <div class="mx-auto flex max-w-sm flex-col gap-3">
        <!-- Una vez enviada, el formulario se reemplaza por el
             agradecimiento: no tiene sentido dejar los campos ni el botón
             habilitados para una voz que ya se mandó (dos clics no deberían
             mandar dos packs idénticos). -->
        <template v-if="submitStatus !== 'sent'">
          <h2 class="text-center text-base font-bold text-slate-100">Comparte tu voz con todos</h2>
          <p class="text-center text-xs text-slate-500">
            Si la envías, la revisamos y, si queda buena, cualquiera va a poder elegirla en su bingo.
          </p>

          <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Nombre de la voz
            <input
              v-model="submitName"
              aria-label="Nombre de tu voz para publicar"
              class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 outline-none focus:border-slate-500"
            />
          </label>
          <p v-if="isSubmitNameDefault" class="text-xs text-amber-400">
            Ponle un nombre a tu voz: "{{ DRAFT_DEFAULT_NAME }}" no sirve para publicarla.
          </p>

          <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Correo
            <input
              v-model="submitEmail"
              type="email"
              placeholder="tu@correo.cl"
              class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 outline-none focus:border-slate-500"
            />
          </label>
          <p class="text-xs text-slate-600">Solo lo usamos para avisarte cuando revisemos tu voz.</p>

          <label class="flex items-start gap-2 text-xs text-slate-400">
            <input v-model="termsAccepted" type="checkbox" class="mt-0.5" />
            <span>
              Confirmo que la voz es mía y acepto los
              <router-link to="/terminos" class="font-semibold text-slate-200 underline">términos de uso</router-link>
            </span>
          </label>

          <button
            class="cursor-pointer rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 px-6 py-3 text-sm font-extrabold text-white shadow-lg transition-all hover:scale-105 hover:shadow-indigo-600/30 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100"
            :disabled="!canSubmitVoice"
            @click="onSubmitVoice"
          >
            {{ submitStatus === 'sending' ? 'Enviando...' : 'Enviar mi voz' }}
          </button>
        </template>

        <!--
          aria-live tiene que vivir en un nodo que ya esté en el DOM antes de
          que cambie su contenido: algunos lectores de pantalla no anuncian
          una región que recién se inserta junto con el texto (que es lo que
          pasaría si el aria-live estuviera en el <p> que entra/sale con
          v-if). Por eso el div envolvente siempre está montado y solo cambia
          lo que hay adentro; queda montado incluso después de que el
          formulario de arriba se reemplace por el agradecimiento.
        -->
        <div aria-live="polite" role="status">
          <p v-if="submitStatus === 'sent'" class="text-center text-xs text-emerald-400">
            ¡Gracias! Tu voz quedó en revisión. Te avisamos por correo cuando la publiquemos.
          </p>
          <p v-else-if="submitStatus === 'error'" class="text-center text-xs text-red-400">
            {{ submitError }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
