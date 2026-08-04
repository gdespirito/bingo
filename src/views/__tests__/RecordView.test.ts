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

// Importar un ZIP de 75 clips dispara ~150 idas y vueltas encadenadas a
// IndexedDB (una por putClip, más las de parseVoiceZip/refresh). fake-indexeddb
// despacha cada una en una macrotarea nueva, así que un solo flushPromises()
// (o unos pocos) no alcanza a drenarlas todas. Se sondea hasta que la
// condición se cumpla, con un techo generoso para no colgar el test si algo
// realmente se rompe.
async function waitUntil(predicate: () => boolean, maxTicks = 800) {
  for (let i = 0; i < maxTicks; i++) {
    if (predicate()) return
    await flushPromises()
  }
  throw new Error('waitUntil: la condición nunca se cumplió')
}

async function uploadZip(wrapper: ReturnType<typeof mountView>, blob: Blob, filename = 'voz.zip') {
  // happy-dom's File no reconoce correctamente los chunks de Blob de Node que
  // usa setup.ts si se le pasan directo; convertir a ArrayBuffer primero evita
  // que el ZIP llegue vacío/corrupto a parseVoiceZip (mismo motivo que el
  // comentario sobre FileReader en voiceZip.ts).
  const buffer = await blob.arrayBuffer()
  const dt = new DataTransfer()
  dt.items.add(new File([buffer], filename, { type: 'application/zip' }))
  const fileInput = wrapper.find('input[type="file"]')
  Object.defineProperty(fileInput.element, 'files', { value: dt.files, configurable: true })
  return fileInput.trigger('change')
}

// El nombre de cada voz importada vive en el `value` de un <input> editable
// (Task 6 fix: antes era un <span>). wrapper.text() no incluye valores de
// input, así que hay que leerlos del DOM directamente.
function importedVoiceNames(wrapper: ReturnType<typeof mountView>): string[] {
  return wrapper.findAll('ul input').map((w) => (w.element as HTMLInputElement).value)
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
    expect(importedVoiceNames(wrapper)).toContain('Tía Marta')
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

  it('usa el nombre escrito en el formulario al importar un ZIP', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.find('input[placeholder="Nombre de la voz"]').setValue('Tío Pedro')
    await uploadZip(wrapper, await fullZip())
    await waitUntil(() => importedVoiceNames(wrapper).includes('Tío Pedro'))

    expect(importedVoiceNames(wrapper)).toContain('Tío Pedro')
    expect(importedVoiceNames(wrapper)).not.toContain('Voz importada')
  })

  it('permite renombrar una voz importada y el nombre nuevo persiste', async () => {
    const lib = useVoiceLibrary()
    await lib.importZip(await fullZip(), 'Voz importada')
    const wrapper = mountView()
    await flushPromises()
    expect(importedVoiceNames(wrapper)).toContain('Voz importada')

    const nameInput = wrapper.find('ul input')
    await nameInput.setValue('Tía Marta')
    await nameInput.trigger('blur')

    // Se espera sobre el estado real de la librería (no sobre el DOM): el
    // input ya muestra 'Tía Marta' apenas se escribe, antes de que
    // renameVoice() termine de persistir, así que leer el DOM daría un falso
    // positivo si el guardado todavía no completó.
    await waitUntil(() => lib.localVoices.value.some((v) => !v.isDraft && v.name === 'Tía Marta'))

    expect(lib.localVoices.value.find((v) => !v.isDraft)?.name).toBe('Tía Marta')

    await flushPromises()
    expect(importedVoiceNames(wrapper)).toContain('Tía Marta')
    expect(importedVoiceNames(wrapper)).not.toContain('Voz importada')
  })
})
