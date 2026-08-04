import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { useAudioRecorder } from '../useAudioRecorder'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb, DRAFT_VOICE_ID, getClip } from '../voiceStorage'

// `control.putClip` expone un hook reemplazable sobre voiceStorage para
// simular un guardado que falla (cuota llena) sin afectar al resto de los
// tests: por defecto delega en la implementación real. Mismo patrón que
// useVoiceLibrary.test.ts.
const { control } = vi.hoisted(() => ({
  control: {
    putClip: null as unknown as typeof import('../voiceStorage').putClip,
    listClipNumbers: null as unknown as typeof import('../voiceStorage').listClipNumbers,
  },
}))

vi.mock('../voiceStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../voiceStorage')>()
  control.putClip = actual.putClip
  control.listClipNumbers = actual.listClipNumbers
  return {
    ...actual,
    putClip: (voiceId: string, number: number, blob: Blob) => control.putClip(voiceId, number, blob),
    listClipNumbers: (voiceId: string) => control.listClipNumbers(voiceId),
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

// Cada componente montado deja un listener de 'keydown' en window y un
// hydrate() en vuelo; si no se desmonta, ambos sobreviven al test y pueden
// interferir con el siguiente (useVoiceLibrary es un singleton compartido
// entre todos los componentes). Se registran acá para desmontarlos todos en
// el afterEach de más abajo.
const mountedWrappers: Array<{ unmount: () => void }> = []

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
  mountedWrappers.push(wrapper)
  return { api, wrapper }
}

// fake-indexeddb despacha cada evento (request success, transaction
// complete) en una macrotarea nueva, y una sola operación de voiceStorage
// encadena dos de esas (la request y luego el commit de la transacción — ver
// el fix de voiceStorage.ts). hydrate() y los flujos de grabación encadenan
// varias operaciones seguidas, así que dos rondas no siempre alcanzan bajo
// carga; se usan más rondas para no depender de que el resto de la suite
// esté en reposo.
async function flush() {
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 0))
  }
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

// A diferencia de FakeMediaRecorder, acá stop() no dispara 'onstop' solo: el
// test decide cuándo llega ese evento con fireStop(), para poder reproducir
// el escenario de dos ciclos de grabación superpuestos (stop() del ciclo
// viejo llegando después de que el ciclo nuevo ya arrancó).
class DeferredMediaRecorder {
  static instances: DeferredMediaRecorder[] = []
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor(
    public stream: MediaStream,
    public options?: MediaRecorderOptions,
  ) {
    DeferredMediaRecorder.instances.push(this)
  }
  start() {}
  stop() {}
  fireStop(text: string) {
    this.ondataavailable?.({ data: blobFor(text) })
    this.onstop?.()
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

// A diferencia de stubMediaDevices, cada llamada a getUserMedia devuelve el
// siguiente stream de la lista: necesario para simular dos ciclos de
// grabación consecutivos, cada uno con su propio micrófono.
function stubMediaDevicesSequence(streams: MediaStream[]) {
  let i = 0
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn().mockImplementation(() => Promise.resolve(streams[i++])) },
    configurable: true,
  })
}

function restoreMediaGlobals() {
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(globalThis, 'MediaRecorder')
}

describe('useAudioRecorder', () => {
  beforeEach(wipe)

  afterEach(() => {
    for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount()
  })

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

  it('un hydrate() fallido no queda en silencio: escribe storageError con un mensaje propio, distinto del de cuota', async () => {
    const realListClipNumbers = control.listClipNumbers
    control.listClipNumbers = async () => {
      throw new Error('el navegador está bloqueando el almacenamiento')
    }

    try {
      const { api } = mountRecorder()
      await flush()

      // Sin el .catch, esto sería una unhandled rejection y storageError
      // quedaría vacío: la vista mostraría "0 / 75 grabados" con el grid
      // vacío aunque las grabaciones existan en disco.
      expect(api.storageError.value).toBe(
        'No se pudieron cargar tus grabaciones guardadas. Recarga la página; si el problema sigue, tu navegador puede estar bloqueando el almacenamiento.',
      )
      // Tiene que ser un mensaje propio, no el mismo texto de "sin espacio":
      // son problemas distintos.
      expect(api.storageError.value).not.toContain('espacio')
    } finally {
      control.listClipNumbers = realListClipNumbers
    }
  })

  it('exportZip vuelve a idle y muestra el error si exportVoiceZip falla', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(1, blobFor('uno'))

    // hydrate() al montar también usa listClipNumbers; se monta primero con
    // la implementación real para que no lo afecte, y recién después se
    // rompe listClipNumbers para que solo falle el exportVoiceZip() de abajo.
    const { api } = mountRecorder()
    await flush()
    expect(api.recordedCount.value).toBe(1)

    const realListClipNumbers = control.listClipNumbers
    control.listClipNumbers = async () => {
      throw new Error('IndexedDB no responde')
    }

    try {
      await api.exportZip()

      // Sin el try/finally, status queda pegado en 'exporting' para siempre:
      // el botón de exportar deshabilitado y toggleRecording inerte.
      expect(api.status.value).toBe('idle')
      expect(api.storageError.value).not.toBe('')
    } finally {
      control.listClipNumbers = realListClipNumbers
    }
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

    it('desmontar los componentes montados les saca el listener de keydown: uno disparado después no los toca', async () => {
      const stream = fakeStream()
      stubMediaDevices(stream)
      globalThis.MediaRecorder = FakeMediaRecorder as unknown as typeof MediaRecorder

      // Monta 9 componentes seguidos sin desmontarlos a mano, como pasa hoy
      // en el resto del archivo (mountRecorder() se llama 9 veces sin
      // unmount()). Cada uno deja su propio listener de 'keydown' en window.
      const apis = Array.from({ length: 9 }, () => mountRecorder().api)
      await flush()

      // Esto es lo que hace el afterEach del describe de más arriba entre
      // cada test. Se corre acá a mano, en el mismo test, para poder seguir
      // usando el MediaRecorder simulado (el afterEach real de este describe
      // interno lo limpia).
      for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount()

      // Sin ese desmontaje, este keydown dispararía startRecording() en los
      // 9 componentes fantasma a la vez (el escenario que describe el
      // hallazgo: "el primer test que despache teclas dispara 9
      // grabaciones").
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
      await flush()

      expect(apis.every((api) => api.status.value === 'idle')).toBe(true)
    })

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

    it('un stop tardío del ciclo anterior no pisa el clip ni el micrófono del ciclo en curso', async () => {
      DeferredMediaRecorder.instances = []
      const streamA = fakeStream()
      const streamB = fakeStream()
      stubMediaDevicesSequence([streamA, streamB])
      globalThis.MediaRecorder = DeferredMediaRecorder as unknown as typeof MediaRecorder

      const { api } = mountRecorder()
      await flush()

      // Ciclo A: graba el número 7 y lo detiene (el evento 'stop' todavía no llega).
      api.goToNumber(7)
      api.toggleRecording()
      await flush()
      expect(api.status.value).toBe('recording')
      api.toggleRecording()
      expect(api.status.value).toBe('idle')

      // Antes de que 'stop' de A llegue, el usuario ya arrancó a grabar el 8.
      api.goToNumber(8)
      api.toggleRecording()
      await flush()
      expect(api.status.value).toBe('recording')

      // Recién ahora llega el 'stop' diferido de A.
      expect(DeferredMediaRecorder.instances).toHaveLength(2)
      DeferredMediaRecorder.instances[0]!.fireStop('audio-siete')
      await flush()

      // El clip del 7 conserva su contenido real (no quedó vacío).
      const clip7 = await getClip(DRAFT_VOICE_ID, 7)
      expect(clip7).not.toBeNull()
      expect(await clip7!.text()).toBe('audio-siete')

      // La grabación del 8 sigue viva: su stream no fue detenido por el
      // 'stop' tardío de A, y el estado sigue en 'recording'.
      const [trackB] = streamB.getTracks() as unknown as [{ stop: ReturnType<typeof vi.fn> }]
      expect(trackB.stop).not.toHaveBeenCalled()
      expect(api.status.value).toBe('recording')

      // Se cierra prolijamente el ciclo de B para no dejar handlers colgando.
      DeferredMediaRecorder.instances[1]!.fireStop('audio-ocho')
      await flush()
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
