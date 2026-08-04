import { describe, it, expect, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createUnhead, headSymbol } from '@unhead/vue'
import RecordView from '../RecordView.vue'
import { useVoiceLibrary } from '@/composables/useVoiceLibrary'
import { closeDb } from '@/composables/voiceStorage'
import { buildVoiceZip, TOTAL_NUMBERS } from '@/composables/voiceZip'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

async function fullZip(): Promise<Blob> {
  const clips = new Map<number, Blob>()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) clips.set(n, blobFor(`n${n}`))
  return buildVoiceZip(clips)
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

function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: RecordView }],
  })
  return mount(RecordView, {
    global: { plugins: [router], provide: { [headSymbol]: createUnhead() } },
  })
}

describe('RecordView', () => {
  beforeEach(wipe)

  it('muestra el botón de importar ZIP', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('Importar ZIP')
  })

  it('lista las voces importadas con su nombre', async () => {
    await useVoiceLibrary().importZip(await fullZip(), 'Tía Marta')
    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('Tía Marta')
    expect(wrapper.text()).toContain('75/75')
  })

  it('el contador refleja lo que ya está guardado', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(1, blobFor('uno'))
    await lib.saveDraftClip(2, blobFor('dos'))

    const wrapper = mountView()
    // El hydrate() de useAudioRecorder encadena varias vueltas a IndexedDB;
    // fake-indexeddb despacha cada una en una macrotarea nueva, así que hace
    // falta más de un tick para que termine (mismo patrón que el `flush()`
    // doble de useAudioRecorder.test.ts).
    await flushPromises()
    await flushPromises()
    expect(wrapper.text()).toContain('2 / 75 grabados')
  })
})
