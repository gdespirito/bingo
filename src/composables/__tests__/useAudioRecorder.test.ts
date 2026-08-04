import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { useAudioRecorder } from '../useAudioRecorder'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb } from '../voiceStorage'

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
})
