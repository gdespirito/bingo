import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useVoiceLibrary } from './useVoiceLibrary'
import { DRAFT_VOICE_ID } from './voiceStorage'
import { TOTAL_NUMBERS } from './voiceZip'

export interface Recording {
  url: string
}

export function useAudioRecorder() {
  const library = useVoiceLibrary()
  const recordings = ref<Map<number, Recording>>(new Map())
  const currentNumber = ref(1)
  const status = ref<'idle' | 'recording' | 'exporting'>('idle')
  const exportProgress = ref(0)
  const storageError = ref('')

  let mediaRecorder: MediaRecorder | null = null
  let stream: MediaStream | null = null

  const recordedCount = computed(() => recordings.value.size)

  async function hydrate() {
    await library.refresh()
    const map = new Map<number, Recording>()
    for (const n of library.draftNumbers.value) {
      const url = await library.getClipUrl(DRAFT_VOICE_ID, n)
      if (url) map.set(n, { url })
    }
    recordings.value = map
  }

  async function startRecording() {
    if (status.value !== 'idle') return
    try {
      const localStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream = localStream
      const recorder = new MediaRecorder(localStream, { mimeType: 'audio/webm;codecs=opus' })
      mediaRecorder = recorder
      // `localStream`, `chunks` y `target` se capturan acá, cuando arranca la
      // grabación, y no se leen de las variables de closure compartidas
      // (`stream`, `recordingChunks`, `currentNumber`) dentro de los handlers:
      // si el usuario detiene y vuelve a grabar antes de que llegue el evento
      // `stop` (asíncrono, tarda mientras el encoder opus hace flush),
      // startRecording ya reasignó esas variables para el ciclo nuevo. Sin
      // esta captura, el onstop viejo construiría el blob desde el array
      // vacío del ciclo nuevo y mataría el stream de la grabación en curso.
      const chunks: Blob[] = []
      const target = currentNumber.value
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data)
      }
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm;codecs=opus' })

        localStream.getTracks().forEach((t) => t.stop())
        if (stream === localStream) stream = null

        void persistClip(target, blob)
      }
      recorder.start()
      status.value = 'recording'
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      stream = null
      status.value = 'idle'
    }
  }

  // Si el navegador se queda sin cuota, el clip recién grabado se pierde. Se
  // muestra en pantalla en vez de fallar en silencio, porque lo único que salva
  // el trabajo hecho hasta ahí es exportar el ZIP.
  async function persistClip(number: number, blob: Blob) {
    try {
      await library.saveDraftClip(number, blob)
      storageError.value = ''
    } catch {
      storageError.value =
        'No se pudo guardar la grabación: el navegador se quedó sin espacio. Exporta el ZIP para no perder lo que llevas.'
      return
    }

    const url = await library.getClipUrl(DRAFT_VOICE_ID, number)
    if (url) {
      const updated = new Map(recordings.value)
      updated.set(number, { url })
      recordings.value = updated
    }
    autoAdvance()
  }

  function stopRecording() {
    if (status.value !== 'recording' || !mediaRecorder) return
    mediaRecorder.stop()
    status.value = 'idle'
  }

  function toggleRecording() {
    if (status.value === 'recording') stopRecording()
    else if (status.value === 'idle') startRecording()
  }

  function autoAdvance() {
    for (let offset = 1; offset <= TOTAL_NUMBERS; offset++) {
      const next = ((currentNumber.value - 1 + offset) % TOTAL_NUMBERS) + 1
      if (!recordings.value.has(next)) {
        currentNumber.value = next
        return
      }
    }
  }

  function goToNumber(n: number) {
    if (n >= 1 && n <= TOTAL_NUMBERS && status.value !== 'recording') {
      currentNumber.value = n
    }
  }

  function playRecording(n: number) {
    const rec = recordings.value.get(n)
    if (rec) new Audio(rec.url).play().catch(() => {})
  }

  async function deleteRecording(n: number) {
    await library.deleteDraftClip(n)
    const updated = new Map(recordings.value)
    updated.delete(n)
    recordings.value = updated
  }

  async function exportZip() {
    if (recordings.value.size === 0 || status.value === 'exporting') return
    status.value = 'exporting'
    exportProgress.value = 0

    // Si exportVoiceZip rechaza (justo lo esperable cuando IndexedDB ya está
    // fallando, o sea cuando exportar es más urgente) el finally es lo único
    // que evita que status quede en 'exporting' para siempre: sin él, el
    // botón de exportar queda deshabilitado y toggleRecording inerte, y solo
    // se sale recargando la página.
    try {
      const content = await library.exportVoiceZip(DRAFT_VOICE_ID, (p) => {
        exportProgress.value = p
      })

      const url = URL.createObjectURL(content)
      const a = document.createElement('a')
      a.href = url
      a.download = 'bingo-audio.zip'
      a.click()
      URL.revokeObjectURL(url)
      storageError.value = ''
    } catch {
      storageError.value = 'No se pudo exportar el ZIP. Intenta de nuevo.'
    } finally {
      status.value = 'idle'
    }
  }

  function isInputFocused(): boolean {
    const tag = document.activeElement?.tagName?.toLowerCase()
    return tag === 'input' || tag === 'textarea' || tag === 'select'
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.code === 'Space' && !e.repeat && !isInputFocused()) {
      e.preventDefault()
      toggleRecording()
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeyDown)
    // Sin el .catch, un fallo acá es una unhandled rejection: /grabar muestra
    // "0 / 75 grabados" con el grid vacío aunque las 75 grabaciones existan
    // en disco, y como recordedCount === 0 el botón de exportar queda
    // deshabilitado — al usuario no le queda ninguna acción.
    hydrate().catch(() => {
      storageError.value =
        'No se pudieron cargar tus grabaciones guardadas. Recarga la página; si el problema sigue, tu navegador puede estar bloqueando el almacenamiento.'
    })
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', onKeyDown)
    if (mediaRecorder && status.value === 'recording') mediaRecorder.stop()
    stream?.getTracks().forEach((t) => t.stop())
  })

  return {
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
  }
}
