import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createUnhead, headSymbol } from '@unhead/vue'
import RecordView from '../RecordView.vue'
import { useVoiceLibrary } from '@/composables/useVoiceLibrary'
import { useVoiceSubmission } from '@/composables/useVoiceSubmission'
import { closeDb } from '@/composables/voiceStorage'
import { buildVoiceZip, TOTAL_NUMBERS } from '@/composables/voiceZip'

// `control.putClip` deja simular un putClip que falla con un DOMException
// real (como el que tira IndexedDB cuando se agota la cuota), para probar
// que RecordView distingue ese caso del de un ZIP inválido. Mismo patrón que
// useAudioRecorder.test.ts / useVoiceLibrary.test.ts.
const { control } = vi.hoisted(() => ({
  control: {
    putClip: null as unknown as typeof import('@/composables/voiceStorage').putClip,
  },
}))

vi.mock('@/composables/voiceStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/composables/voiceStorage')>()
  control.putClip = actual.putClip
  return {
    ...actual,
    putClip: (voiceId: string, number: number, blob: Blob) => control.putClip(voiceId, number, blob),
  }
})

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

async function fullZip(): Promise<Blob> {
  const clips = new Map<number, Blob>()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) clips.set(n, blobFor(`n${n}`))
  return buildVoiceZip(clips)
}

async function zipWithNoAudio(): Promise<Blob> {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  zip.file('README.txt', 'esto no es audio')
  const buffer = await zip.generateAsync({ type: 'arraybuffer' })
  return new Blob([buffer], { type: 'application/zip' })
}

async function wipe() {
  useVoiceSubmission().reset()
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
    routes: [
      { path: '/', component: RecordView },
      { path: '/terminos', component: { template: '<div />' } },
    ],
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

function importButton(wrapper: ReturnType<typeof mountView>) {
  return wrapper.findAll('button').find((b) => b.text() === 'Importar ZIP' || b.text() === 'Importando...')!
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
    // fake-indexeddb despacha cada una en una macrotarea nueva (y cada
    // transacción espera además a 'complete', no solo al éxito de la
    // request individual — ver el fix de voiceStorage.ts), así que hace
    // falta más de un tick para que termine (mismo patrón que el `flush()`
    // doble de useAudioRecorder.test.ts).
    await waitUntil(() => wrapper.text().includes('2 / 75 grabados'))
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

  it('deshabilita el botón de importar mientras la importación está en curso', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(importButton(wrapper).text()).toBe('Importar ZIP')
    expect(importButton(wrapper).attributes('disabled')).toBeUndefined()

    const uploadDone = uploadZip(wrapper, await fullZip())
    await flushPromises()

    expect(importButton(wrapper).text()).toBe('Importando...')
    expect(importButton(wrapper).attributes('disabled')).toBeDefined()

    await waitUntil(() => importedVoiceNames(wrapper).length === 1)
    await uploadDone

    expect(importButton(wrapper).text()).toBe('Importar ZIP')
    expect(importButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('un segundo intento de importar mientras el primero sigue en curso no crea una voz duplicada', async () => {
    const wrapper = mountView()
    await flushPromises()

    const zip = await fullZip()
    const first = uploadZip(wrapper, zip, 'primero.zip')
    await flushPromises() // deja que el primer onFilePicked entre y ponga isImporting en true

    // El usuario alcanza a volver a elegir el mismo archivo antes de que
    // termine el primer intento: sin el guard, esto dispara un segundo
    // importZip() con un id nuevo y quedan dos voces duplicadas.
    const second = uploadZip(wrapper, zip, 'segundo.zip')

    await Promise.all([first, second])
    // Se espera bastante más de lo que toma una sola importación completa:
    // si el guard no existiera, un segundo importZip() concurrente también
    // terminaría en este lapso y aparecerían dos voces en vez de una.
    for (let i = 0; i < 1600; i++) await flushPromises()

    expect(importedVoiceNames(wrapper)).toHaveLength(1)
  })

  it('distingue un fallo de cuota al importar de un ZIP inválido', async () => {
    const realPutClip = control.putClip
    control.putClip = async () => {
      throw new DOMException('boom', 'QuotaExceededError')
    }

    try {
      const wrapper = mountView()
      await flushPromises()

      await uploadZip(wrapper, await fullZip())
      await waitUntil(() => wrapper.text().includes('No hay espacio suficiente'))

      expect(wrapper.text()).toContain(
        'No hay espacio suficiente para guardar esta voz. Libera espacio o elimina alguna voz guardada.',
      )
      // No es el mensaje genérico de ZIP inválido: el ZIP era perfecto, lo
      // que faltó fue espacio.
      expect(wrapper.text()).not.toContain('No se pudo leer el ZIP')
    } finally {
      control.putClip = realPutClip
    }
  })

  it('un zip sin ningún .webm muestra un mensaje distinto al de "le faltan algunos números"', async () => {
    const wrapper = mountView()
    await flushPromises()

    await uploadZip(wrapper, await zipWithNoAudio())
    await waitUntil(() => wrapper.text().includes('Ese ZIP no tiene ningún audio del bingo'))

    expect(wrapper.text()).toContain('Ese ZIP no tiene ningún audio del bingo. ¿Seguro que es el archivo correcto?')
    expect(wrapper.text()).not.toContain('Al ZIP le faltan los números')
  })

  it('renombrar una voz importada con el campo vacío restaura el nombre anterior en el input', async () => {
    const lib = useVoiceLibrary()
    await lib.importZip(await fullZip(), 'Voz importada')
    const wrapper = mountView()
    await flushPromises()

    const nameInput = wrapper.find('ul input')
    await nameInput.setValue('')
    await nameInput.trigger('blur')
    await flushPromises()

    expect((nameInput.element as HTMLInputElement).value).toBe('Voz importada')
    expect(lib.localVoices.value.find((v) => !v.isDraft)?.name).toBe('Voz importada')
  })

  it('renombrar el borrador con el campo vacío restaura el nombre anterior en el input', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(1, blobFor('uno'))
    const wrapper = mountView()
    await waitUntil(() => wrapper.find('input[placeholder="Mi voz"]').exists())

    const draftInput = wrapper.find('input[placeholder="Mi voz"]')
    await draftInput.setValue('')
    await draftInput.trigger('blur')
    await flushPromises()

    expect((draftInput.element as HTMLInputElement).value).toBe('Mi voz')
  })

  it('los inputs de nombre de las voces importadas tienen aria-label con el nombre de la voz', async () => {
    await useVoiceLibrary().importZip(await fullZip(), 'Tía Marta')
    const wrapper = mountView()
    await flushPromises()

    const nameInput = wrapper.find('ul input')
    expect(nameInput.attributes('aria-label')).toBe('Nombre de Tía Marta')
  })

  it('el formulario para compartir la voz no aparece con un borrador incompleto', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(1, blobFor('uno'))

    const wrapper = mountView()
    await waitUntil(() => wrapper.text().includes('1 / 75 grabados'))

    expect(wrapper.text()).not.toContain('Comparte tu voz con todos')
  })

  it('el formulario para compartir la voz no aparece sin una api configurada, aunque el borrador esté completo', async () => {
    // Este es el estado real de hoy (el backend todavía no está desplegado
    // y el Dockerfile no pasa VITE_API_URL) y también el default en los
    // tests, que tampoco la definen: sin este gate, cada carga de /grabar
    // armaría un formulario que, al enviarse, no tiene a quién llegarle.
    expect(import.meta.env.VITE_API_URL).toBeUndefined()
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))

    const wrapper = mountView()
    await waitUntil(() => wrapper.text().includes('75 / 75 grabados'))

    expect(wrapper.text()).not.toContain('Comparte tu voz con todos')
  })

  it('el formulario para compartir la voz aparece cuando el borrador está completo y hay api configurada', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))

    try {
      const wrapper = mountView()
      await waitUntil(() => wrapper.text().includes('Comparte tu voz con todos'))

      expect(wrapper.text()).toContain('Comparte tu voz con todos')
      expect(wrapper.text()).toContain('términos de uso')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('anuncia el resultado del envío en una región aria-live', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    useVoiceSubmission().reset()
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ data: { status: 'pending' } }),
      { status: 201 },
    )))

    try {
      const wrapper = mountView()
      await waitUntil(() => wrapper.text().includes('Comparte tu voz con todos'))

      const liveRegion = wrapper.find('[aria-live="polite"]')
      expect(liveRegion.exists()).toBe(true)
      // Está montada desde el principio (no recién cuando llega el
      // resultado): algunos lectores de pantalla no anuncian una región
      // aria-live que se inserta al mismo tiempo que su contenido.
      expect(liveRegion.text()).toBe('')

      await wrapper.find('[aria-label="Nombre de tu voz para publicar"]').setValue('Tía Marta')
      await wrapper.find('input[type="email"]').setValue('tia@example.com')
      await wrapper.find('input[type="checkbox"]').setValue(true)
      await wrapper.findAll('button').find((b) => b.text() === 'Enviar mi voz')!.trigger('click')

      await waitUntil(() => liveRegion.text().includes('Gracias'))
      expect(liveRegion.text()).toContain('quedó en revisión')
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })

  it('el botón de enviar sigue deshabilitado mientras el nombre de la voz sea el default "Mi voz"', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))

    try {
      const wrapper = mountView()
      await waitUntil(() => wrapper.text().includes('Comparte tu voz con todos'))

      // El nombre del borrador precarga el campo, y el borrador por defecto
      // se llama "Mi voz": sin la validación, esto se publicaría con ese
      // nombre para todos.
      await wrapper.find('input[type="email"]').setValue('tia@example.com')
      await wrapper.find('input[type="checkbox"]').setValue(true)

      const boton = wrapper.findAll('button').find((b) => b.text() === 'Enviar mi voz')!
      expect(boton.attributes('disabled')).toBeDefined()
      expect(wrapper.text()).toContain('Ponle un nombre a tu voz')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('el botón de enviar sigue deshabilitado con un correo de formato inválido', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))

    try {
      const wrapper = mountView()
      await waitUntil(() => wrapper.text().includes('Comparte tu voz con todos'))

      await wrapper.find('[aria-label="Nombre de tu voz para publicar"]').setValue('Tía Marta')
      await wrapper.find('input[type="email"]').setValue('no-es-un-correo')
      await wrapper.find('input[type="checkbox"]').setValue(true)

      const boton = wrapper.findAll('button').find((b) => b.text() === 'Enviar mi voz')!
      expect(boton.attributes('disabled')).toBeDefined()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('el botón de enviar se habilita con un nombre propio, correo válido y términos aceptados', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))

    try {
      const wrapper = mountView()
      await waitUntil(() => wrapper.text().includes('Comparte tu voz con todos'))

      await wrapper.find('[aria-label="Nombre de tu voz para publicar"]').setValue('Tía Marta')
      await wrapper.find('input[type="email"]').setValue('tia@example.com')
      await wrapper.find('input[type="checkbox"]').setValue(true)

      const boton = wrapper.findAll('button').find((b) => b.text() === 'Enviar mi voz')!
      expect(boton.attributes('disabled')).toBeUndefined()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('tras un envío exitoso, el formulario se reemplaza por el agradecimiento y no se puede reenviar', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ data: { status: 'pending' } }),
      { status: 201 },
    )))

    try {
      const wrapper = mountView()
      await waitUntil(() => wrapper.text().includes('Comparte tu voz con todos'))

      await wrapper.find('[aria-label="Nombre de tu voz para publicar"]').setValue('Tía Marta')
      await wrapper.find('input[type="email"]').setValue('tia@example.com')
      await wrapper.find('input[type="checkbox"]').setValue(true)
      await wrapper.findAll('button').find((b) => b.text() === 'Enviar mi voz')!.trigger('click')

      await waitUntil(() => wrapper.text().includes('quedó en revisión'))

      // El formulario -incluido el botón de enviar- ya no existe: no hay
      // forma de mandar la misma voz dos veces desde acá.
      expect(wrapper.find('input[type="email"]').exists()).toBe(false)
      expect(wrapper.findAll('button').some((b) => b.text() === 'Enviar mi voz')).toBe(false)
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })

  it('al volver a montar la vista, el estado de un envío anterior no queda pegado', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ data: { status: 'pending' } }),
      { status: 201 },
    )))

    try {
      const wrapper = mountView()
      await waitUntil(() => wrapper.text().includes('Comparte tu voz con todos'))

      await wrapper.find('[aria-label="Nombre de tu voz para publicar"]').setValue('Tía Marta')
      await wrapper.find('input[type="email"]').setValue('tia@example.com')
      await wrapper.find('input[type="checkbox"]').setValue(true)
      await wrapper.findAll('button').find((b) => b.text() === 'Enviar mi voz')!.trigger('click')
      await waitUntil(() => wrapper.text().includes('quedó en revisión'))

      wrapper.unmount()
      // Sanity check: sin el reset del montaje, el singleton de módulo
      // seguiría en 'sent' para siempre.
      expect(useVoiceSubmission().status.value).toBe('sent')

      const again = mountView()
      await flushPromises()

      expect(useVoiceSubmission().status.value).toBe('idle')
      expect(again.text()).not.toContain('quedó en revisión')
      expect(again.text()).toContain('Comparte tu voz con todos')
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })
})
