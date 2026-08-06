import { describe, it, expect, beforeEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { useBingoAudio, remoteSpeakers } from '../useBingoAudio'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb, DRAFT_VOICE_ID } from '../voiceStorage'
import { buildVoiceZip, TOTAL_NUMBERS } from '../voiceZip'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

async function fullZip(): Promise<Blob> {
  const clips = new Map<number, Blob>()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) clips.set(n, blobFor(`n${n}`))
  return buildVoiceZip(clips)
}

async function fillDraft(lib: ReturnType<typeof useVoiceLibrary>) {
  for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))
}

// Stub de Audio: happy-dom no implementa la reproducción real, así que se
// reemplaza el constructor global para poder observar con qué `src` se creó
// cada elemento, sin depender del pipeline real de audio. Sigue el mismo
// patrón que el FakeMediaRecorder de useAudioRecorder.test.ts.
class FakeAudio {
  src: string
  preload = ''
  currentTime = 0
  private listeners = new Map<string, Array<() => void>>()
  constructor(src: string) {
    this.src = src
  }
  addEventListener(type: string, cb: () => void) {
    const arr = this.listeners.get(type) ?? []
    arr.push(cb)
    this.listeners.set(type, arr)
  }
  load() {
    queueMicrotask(() => this.listeners.get('canplaythrough')?.forEach((cb) => cb()))
  }
  play() {
    return Promise.resolve()
  }
}

function withFakeAudio<T>(instances: FakeAudio[], run: () => Promise<T>): Promise<T> {
  const RealAudio = globalThis.Audio
  class TrackedFakeAudio extends FakeAudio {
    constructor(src: string) {
      super(src)
      instances.push(this)
    }
  }
  globalThis.Audio = TrackedFakeAudio as unknown as typeof Audio
  return run().finally(() => {
    globalThis.Audio = RealAudio
  })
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

describe('useBingoAudio', () => {
  beforeEach(wipe)

  it('lista las cinco voces remotas cuando no hay voces locales', () => {
    const { speakers } = useBingoAudio()
    expect(speakers.value).toHaveLength(5)
    expect(speakers.value.every((s) => s.kind === 'remote')).toBe(true)
    expect(speakers.value[0]!.id).toBe('cristian')
  })

  it('agrega una voz local completa al final de la lista', async () => {
    const lib = useVoiceLibrary()
    const id = await lib.importZip(await fullZip(), 'Tía Marta')

    const { speakers } = useBingoAudio()
    const local = speakers.value.find((s) => s.id === id)
    expect(local).toBeDefined()
    expect(local!.kind).toBe('local')
    expect(local!.name).toBe('Tía Marta')
    expect(speakers.value.at(-1)!.id).toBe(id)
  })

  it('no ofrece voces locales incompletas', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(1, blobFor('uno'))

    const { speakers } = useBingoAudio()
    expect(speakers.value).toHaveLength(5)
  })

  it('ignora un id de voz que no existe al seleccionar', () => {
    const { setSpeaker, selectedSpeakerId } = useBingoAudio()
    const antes = selectedSpeakerId.value
    setSpeaker('no-existe')
    expect(selectedSpeakerId.value).toBe(antes)
  })

  it('selecciona una voz local existente', async () => {
    const lib = useVoiceLibrary()
    const id = await lib.importZip(await fullZip(), 'Tía Marta')

    const { setSpeaker, selectedSpeakerId } = useBingoAudio()
    setSpeaker(id)
    expect(selectedSpeakerId.value).toBe(id)
  })

  it('no reutiliza el audio de un clip local después de regrabarlo', async () => {
    const lib = useVoiceLibrary()
    await fillDraft(lib)

    const instances: FakeAudio[] = []
    await withFakeAudio(instances, async () => {
      const { soundEnabled, setSpeaker, playNumber } = useBingoAudio()
      const wasEnabled = soundEnabled.value
      setSpeaker(DRAFT_VOICE_ID)
      soundEnabled.value = true

      try {
        await playNumber(1)
        expect(instances).toHaveLength(1)
        const firstSrc = instances[0]!.src

        await lib.saveDraftClip(1, blobFor('n1-regrabado'))
        await playNumber(1)

        expect(instances).toHaveLength(2)
        const secondSrc = instances[1]!.src
        expect(secondSrc).not.toBe(firstSrc)
      } finally {
        soundEnabled.value = wasEnabled
      }
    })
  })

  it('reasigna a la primera voz remota si desaparece la voz local seleccionada', async () => {
    const lib = useVoiceLibrary()
    const id = await lib.importZip(await fullZip(), 'Tía Marta')

    const { setSpeaker, selectedSpeakerId } = useBingoAudio()
    setSpeaker(id)
    expect(selectedSpeakerId.value).toBe(id)

    await lib.removeVoice(id)
    await nextTick()

    expect(selectedSpeakerId.value).toBe(remoteSpeakers[0]!.id)
  })

  it('no reproduce nada si el id seleccionado no resuelve a ningún speaker conocido', async () => {
    const instances: FakeAudio[] = []
    await withFakeAudio(instances, async () => {
      const { soundEnabled, selectedSpeakerId, playNumber } = useBingoAudio()
      const wasEnabled = soundEnabled.value
      const before = selectedSpeakerId.value
      soundEnabled.value = true
      selectedSpeakerId.value = 'fantasma'

      try {
        await expect(playNumber(1)).resolves.toBeUndefined()
        expect(instances).toHaveLength(0)
      } finally {
        selectedSpeakerId.value = before
        soundEnabled.value = wasEnabled
      }
    })
  })

  it('suma las voces que devuelve la api a las cinco fijas', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 1, slug: 'tia-marta', name: 'Tía Marta', base_url: 'https://storage.freshwork.dev/bingo/tia-marta' }],
    }), { status: 200 })))

    const { fetchRemoteVoices, speakers } = useBingoAudio()
    await fetchRemoteVoices()

    expect(speakers.value.map((s) => s.id)).toContain('tia-marta')
    expect(speakers.value.filter((s) => s.kind === 'remote')).toHaveLength(6)
    vi.unstubAllGlobals()
  })

  it('se queda con las cinco fijas si la api falla', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))

    const { fetchRemoteVoices, speakers } = useBingoAudio()
    await fetchRemoteVoices()

    expect(speakers.value.filter((s) => s.kind === 'remote')).toHaveLength(5)
    vi.unstubAllGlobals()
  })

  it('no duplica un slug que la api devuelve dos veces', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [
        { id: 1, slug: 'tia-marta', name: 'Tía Marta', base_url: 'https://storage.freshwork.dev/bingo/tia-marta' },
        { id: 2, slug: 'tia-marta', name: 'Tía Marta (otro registro)', base_url: 'https://storage.freshwork.dev/bingo/tia-marta-2' },
      ],
    }), { status: 200 })))

    const { fetchRemoteVoices, speakers } = useBingoAudio()
    await fetchRemoteVoices()

    const tiaMartas = speakers.value.filter((s) => s.id === 'tia-marta')
    expect(tiaMartas).toHaveLength(1)
    // Se conserva la primera aparición.
    expect(tiaMartas[0]!.name).toBe('Tía Marta')
    vi.unstubAllGlobals()
  })
})
