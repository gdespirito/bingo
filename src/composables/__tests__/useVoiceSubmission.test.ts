import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { useVoiceSubmission } from '../useVoiceSubmission'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb, DRAFT_VOICE_ID } from '../voiceStorage'
import { buildVoiceZip, TOTAL_NUMBERS } from '../voiceZip'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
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

async function seedFullDraft() {
  const lib = useVoiceLibrary()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))
}

describe('useVoiceSubmission', () => {
  beforeEach(wipe)
  afterEach(() => vi.unstubAllGlobals())

  it('envía nombre, correo, aceptación de términos y el zip', async () => {
    await seedFullDraft()

    // `FormData.get('zip')` no sirve para comprobar el adjunto: happy-dom
    // valida `instanceof` contra su propia clase Blob interna, distinta de
    // la de node:buffer que usa buildVoiceZip (necesaria para que IndexedDB
    // pueda clonar el blob vía structuredClone), así que un Blob real
    // termina coaccionado a texto ("[object Blob]") al pasar por form.get()
    // en este entorno de test. Se espía form.set() para inspeccionar el
    // argumento tal como lo pasó useVoiceSubmission, sin depender de esa
    // limitación puntual de happy-dom.
    const setSpy = vi.spyOn(FormData.prototype, 'set')
    let capturado: FormData | null = null
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      capturado = init.body as FormData
      return new Response(JSON.stringify({ data: { status: 'pending' } }), { status: 201 })
    }))

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(sub.status.value).toBe('sent')
    expect(capturado!.get('name')).toBe('Tía Marta')
    expect(capturado!.get('email')).toBe('tia@example.com')
    expect(capturado!.get('terms_accepted')).toBe('1')

    const zipCall = setSpy.mock.calls.find(([key]) => key === 'zip')
    expect(zipCall).toBeDefined()
    const zipArg = zipCall![1]
    expect(typeof zipArg).not.toBe('string')
    expect((zipArg as Blob).size).toBeGreaterThan(0)
    setSpy.mockRestore()
  })

  it('reporta el error de validación que devuelve la API', async () => {
    await seedFullDraft()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ message: 'Datos inválidos', errors: { zip: ['Al ZIP le faltan los números: 3'] } }),
      { status: 422 },
    )))

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(sub.status.value).toBe('error')
    expect(sub.errorMessage.value).toContain('3')
  })

  it('avisa cuando se superó el límite de envíos', async () => {
    await seedFullDraft()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429 })))

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(sub.status.value).toBe('error')
    expect(sub.errorMessage.value).toContain('Enviaste')
  })

  it('avisa cuando no hay conexión sin perder la grabación', async () => {
    await seedFullDraft()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(sub.status.value).toBe('error')
    expect(sub.errorMessage.value).toContain('conexión')
    // La voz sigue completa en el navegador: enviar no destruye nada.
    await useVoiceLibrary().refresh()
    expect(useVoiceLibrary().draftNumbers.value).toHaveLength(TOTAL_NUMBERS)
  })

  it('no envía una voz incompleta', async () => {
    await useVoiceLibrary().saveDraftClip(1, blobFor('uno'))
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(sub.status.value).toBe('error')
  })
})
