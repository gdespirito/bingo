import { describe, it, expect, beforeEach } from 'vitest'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb, DRAFT_VOICE_ID, listClipNumbers, getVoice } from '../voiceStorage'
import { buildVoiceZip, IncompleteVoiceZipError, TOTAL_NUMBERS } from '../voiceZip'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

async function fullZip(): Promise<Blob> {
  const clips = new Map<number, Blob>()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) clips.set(n, blobFor(`n${n}`))
  return buildVoiceZip(clips)
}

async function partialZip(): Promise<Blob> {
  const clips = new Map<number, Blob>()
  for (let n = 1; n <= 10; n++) clips.set(n, blobFor(`n${n}`))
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

describe('useVoiceLibrary', () => {
  beforeEach(wipe)

  it('parte sin voces locales', async () => {
    const lib = useVoiceLibrary()
    await lib.refresh()
    expect(lib.localVoices.value).toEqual([])
  })

  it('crea el borrador al guardar el primer clip', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(5, blobFor('cinco'))

    expect(lib.draftNumbers.value).toEqual([5])
    expect(lib.localVoices.value).toHaveLength(1)
    expect(lib.localVoices.value[0]!.isDraft).toBe(true)
    expect(lib.localVoices.value[0]!.name).toBe('Mi voz')
    expect(lib.localVoices.value[0]!.count).toBe(1)
    expect(lib.localVoices.value[0]!.complete).toBe(false)
  })

  it('recupera el borrador desde indexeddb después de un refresh', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(5, blobFor('cinco'))
    await lib.saveDraftClip(9, blobFor('nueve'))

    lib.resetForTests()
    expect(lib.draftNumbers.value).toEqual([])

    await lib.refresh()
    expect(lib.draftNumbers.value).toEqual([5, 9])
  })

  it('borra un clip del borrador', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(5, blobFor('cinco'))
    await lib.deleteDraftClip(5)
    expect(lib.draftNumbers.value).toEqual([])
    expect(await listClipNumbers(DRAFT_VOICE_ID)).toEqual([])
  })

  it('marca el borrador como completo con los 75 clips', async () => {
    const lib = useVoiceLibrary()
    for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))
    expect(lib.localVoices.value[0]!.complete).toBe(true)
    expect(lib.localVoices.value[0]!.count).toBe(75)
  })

  it('importa un zip completo como voz nueva', async () => {
    const lib = useVoiceLibrary()
    const id = await lib.importZip(await fullZip(), 'Tía Marta')

    expect(id).not.toBe(DRAFT_VOICE_ID)
    const voice = lib.localVoices.value.find((v) => v.id === id)
    expect(voice!.name).toBe('Tía Marta')
    expect(voice!.complete).toBe(true)
    expect(voice!.isDraft).toBe(false)
    expect(await listClipNumbers(id)).toHaveLength(75)
  })

  it('rechaza un zip incompleto sin dejar rastro', async () => {
    const lib = useVoiceLibrary()
    await expect(lib.importZip(await partialZip(), 'Incompleta')).rejects.toThrow(
      IncompleteVoiceZipError,
    )
    expect(lib.localVoices.value).toEqual([])
  })

  it('exporta una voz a un zip que se puede volver a importar', async () => {
    const lib = useVoiceLibrary()
    const id = await lib.importZip(await fullZip(), 'Tía Marta')

    const zip = await lib.exportVoiceZip(id)
    const otroId = await lib.importZip(zip, 'Copia')

    expect(await listClipNumbers(otroId)).toHaveLength(75)
  })

  it('renombra una voz', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(1, blobFor('uno'))
    await lib.renameVoice(DRAFT_VOICE_ID, 'La voz del tata')

    expect(lib.localVoices.value[0]!.name).toBe('La voz del tata')
    expect((await getVoice(DRAFT_VOICE_ID))!.name).toBe('La voz del tata')
  })

  it('elimina una voz con todos sus clips', async () => {
    const lib = useVoiceLibrary()
    const id = await lib.importZip(await fullZip(), 'Tía Marta')
    await lib.removeVoice(id)

    expect(lib.localVoices.value.find((v) => v.id === id)).toBeUndefined()
    expect(await listClipNumbers(id)).toEqual([])
  })

  it('devuelve una url para un clip existente y null si no está', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(3, blobFor('tres'))

    const url = await lib.getClipUrl(DRAFT_VOICE_ID, 3)
    expect(url).toBeTypeOf('string')
    expect(await lib.getClipUrl(DRAFT_VOICE_ID, 4)).toBeNull()
  })

  it('reutiliza la misma url para el mismo clip', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(3, blobFor('tres'))

    const a = await lib.getClipUrl(DRAFT_VOICE_ID, 3)
    const b = await lib.getClipUrl(DRAFT_VOICE_ID, 3)
    expect(a).toBe(b)
  })

  it('el borrador va primero en la lista', async () => {
    const lib = useVoiceLibrary()
    await lib.importZip(await fullZip(), 'Importada')
    await lib.saveDraftClip(1, blobFor('uno'))

    expect(lib.localVoices.value[0]!.isDraft).toBe(true)
    expect(lib.localVoices.value[1]!.name).toBe('Importada')
  })
})
