import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { useAudioRecorder } from '../useAudioRecorder'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb } from '../voiceStorage'

// `control.putClip` expone un hook reemplazable sobre voiceStorage para
// simular un guardado que falla (cuota llena) sin afectar al resto de los
// tests: por defecto delega en la implementación real. Mismo patrón que
// useVoiceLibrary.test.ts.
const { control } = vi.hoisted(() => ({
  control: {
    putClip: null as unknown as typeof import('../voiceStorage').putClip,
  },
}))

vi.mock('../voiceStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../voiceStorage')>()
  control.putClip = actual.putClip
  return {
    ...actual,
    putClip: (voiceId: string, number: number, blob: Blob) => control.putClip(voiceId, number, blob),
  }
})

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

async function wipe() {
  useVoiceLibrary().resetForTests()
  closeDb()
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('bingo-voices')
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

// El composable usa onMounted, así que necesita vivir dentro de un componente.
function mountRecorder() {
  let api!: ReturnType<typeof useAudioRecorder>
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useAudioRecorder()
        return () => null
      },
    }),
  )
  return { api, wrapper }
}

async function flush() {
  await new Promise((r) => setTimeout(r, 0))
  await new Promise((r) => setTimeout(r, 0))
}

// happy-dom no implementa MediaRecorder ni navigator.mediaDevices. Este stub
// simula un ciclo start()/stop() real: el evento `stop` se dispara en una
// microtarea posterior (queueMicrotask), tal como en un navegador real, para
// poder reproducir la ventana de carrera entre stopRecording() (síncrono) y
// onstop (asíncrono).
class FakeMediaRecorder {
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor(
    public stream: MediaStream,
    public options?: MediaRecorderOptions,
  ) {}
  start() {}
  stop() {
    queueMicrotask(() => {
      this.ondataavailable?.({ data: blobFor('audio') })
      this.onstop?.()
    })
  }
}

class ThrowingMediaRecorder {
  constructor() {
    throw new Error('mimeType no soportado')
  }
}

function fakeStream(): MediaStream {
  const track = { stop: vi.fn() }
  return { getTracks: () => [track] } as unknown as MediaStream
}

function stubMediaDevices(stream: MediaStream) {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    configurable: true,
  })
}

function restoreMediaGlobals() {
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(globalThis, 'MediaRecorder')
}

describe('useAudioRecorder', () => {
  beforeEach(wipe)

  it('parte sin grabaciones', async () => {
    const { api } = mountRecorder()
    await flush()
    expect(api.recordedCount.value).toBe(0)
    expect(api.currentNumber.value).toBe(1)
  })

  it('hidrata las grabaciones guardadas al montar', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(4, blobFor('cuatro'))
    await lib.saveDraftClip(8, blobFor('ocho'))

    const { api } = mountRecorder()
    await flush()

    expect(api.recordedCount.value).toBe(2)
    expect(api.recordings.value.has(4)).toBe(true)
    expect(api.recordings.value.has(8)).toBe(true)
  })

  it('borrar una grabación la saca de indexeddb', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(4, blobFor('cuatro'))

    const { api } = mountRecorder()
    await flush()
    await api.deleteRecording(4)

    expect(api.recordings.value.has(4)).toBe(false)
    await lib.refresh()
    expect(lib.draftNumbers.value).toEqual([])
  })

  it('goToNumber acepta el rango 1-75 y rechaza fuera de rango', async () => {
    const { api } = mountRecorder()
    await flush()

    api.goToNumber(75)
    expect(api.currentNumber.value).toBe(75)
    api.goToNumber(76)
    expect(api.currentNumber.value).toBe(75)
    api.goToNumber(0)
    expect(api.currentNumber.value).toBe(75)
  })

  it('parte sin error de almacenamiento', async () => {
    const { api } = mountRecorder()
    await flush()
    expect(api.storageError.value).toBe('')
  })

  describe('con MediaRecorder simulado', () => {
    afterEach(restoreMediaGlobals)

    it('guarda el clip bajo el número que se estaba grabando, aunque currentNumber cambie antes de persistir', async () => {
      const stream = fakeStream()
      stubMediaDevices(stream)
      globalThis.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder

      const { api } = mountRecorder()
      await flush()

      api.goToNumber(7)
      api.toggleRecording() // startRecording: captura currentNumber (7) como target
      await flush()
      expect(api.status.value).toBe('recording')

      api.toggleRecording() // stopRecording: status pasa a 'idle' de forma síncrona,
      // pero el evento 'stop' (y persistClip) todavía no corrió.
      api.goToNumber(20) // ventana de carrera: goToNumber ya no está bloqueado
      expect(api.currentNumber.value).toBe(20)

      await flush() // deja correr el 'stop' diferido y persistClip

      expect(api.recordings.value.has(7)).toBe(true)
      expect(api.recordings.value.has(20)).toBe(false)
    })

    it('libera el micrófono si MediaRecorder falla al construirse', async () => {
      const stream = fakeStream()
      stubMediaDevices(stream)
      globalThis.MediaRecorder = ThrowingMediaRecorder as unknown as typeof MediaRecorder

      const { api } = mountRecorder()
      await flush()

      api.toggleRecording()
      await flush()

      expect(api.status.value).toBe('idle')
      const [track] = stream.getTracks() as unknown as [{ stop: ReturnType<typeof vi.fn> }]
      expect(track.stop).toHaveBeenCalled()
    })

    it('setea storageError con el mensaje correcto y no avanza automáticamente cuando falla el guardado', async () => {
      const stream = fakeStream()
      stubMediaDevices(stream)
      globalThis.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder

      const realPutClip = control.putClip
      control.putClip = async () => {
        throw new Error('QuotaExceededError')
      }

      try {
        const { api } = mountRecorder()
        await flush()

        api.toggleRecording()
        await flush()
        api.toggleRecording()
        await flush()

        expect(api.storageError.value).toContain('espacio')
        expect(api.currentNumber.value).toBe(1) // autoAdvance no corrió
        expect(api.recordedCount.value).toBe(0)
      } finally {
        control.putClip = realPutClip
      }
    })

    it('un guardado exitoso posterior limpia storageError', async () => {
      const stream = fakeStream()
      stubMediaDevices(stream)
      globalThis.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder

      const realPutClip = control.putClip
      let shouldFail = true
      control.putClip = async (voiceId, number, blob) => {
        if (shouldFail) {
          shouldFail = false
          throw new Error('QuotaExceededError')
        }
        return realPutClip(voiceId, number, blob)
      }

      try {
        const { api } = mountRecorder()
        await flush()

        api.toggleRecording()
        await flush()
        api.toggleRecording()
        await flush()
        expect(api.storageError.value).not.toBe('')

        api.toggleRecording()
        await flush()
        api.toggleRecording()
        await flush()

        expect(api.storageError.value).toBe('')
        expect(api.recordedCount.value).toBe(1)
      } finally {
        control.putClip = realPutClip
      }
    })
  })
})
