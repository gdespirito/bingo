import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb, DRAFT_VOICE_ID, listClipNumbers, listVoices, getVoice, putVoice } from '../voiceStorage'
import { buildVoiceZip, IncompleteVoiceZipError, TOTAL_NUMBERS } from '../voiceZip'

// `control` expone hooks reemplazables sobre voiceStorage para simular fallos
// (QuotaExceededError a mitad de una importación) y carreras (refreshes que
// terminan en desorden), sin afectar el resto de los tests: por defecto cada
// hook delega en la implementación real.
const { control } = vi.hoisted(() => ({
  control: {
    putClip: null as unknown as typeof import('../voiceStorage').putClip,
    listVoices: null as unknown as typeof import('../voiceStorage').listVoices,
    listClipNumbers: null as unknown as typeof import('../voiceStorage').listClipNumbers,
    deleteVoice: null as unknown as typeof import('../voiceStorage').deleteVoice,
  },
}))

vi.mock('../voiceStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../voiceStorage')>()
  control.putClip = actual.putClip
  control.listVoices = actual.listVoices
  control.listClipNumbers = actual.listClipNumbers
  control.deleteVoice = actual.deleteVoice
  return {
    ...actual,
    putClip: (voiceId: string, number: number, blob: Blob) => control.putClip(voiceId, number, blob),
    listVoices: () => control.listVoices(),
    listClipNumbers: (voiceId: string) => control.listClipNumbers(voiceId),
    deleteVoice: (id: string) => control.deleteVoice(id),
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

  it('revierte una importación si un putClip falla a mitad de camino', async () => {
    const lib = useVoiceLibrary()
    const realPutClip = control.putClip
    let calls = 0
    control.putClip = async (voiceId, number, blob) => {
      calls++
      if (calls === 40) throw new Error('QuotaExceededError')
      return realPutClip(voiceId, number, blob)
    }

    try {
      await expect(lib.importZip(await fullZip(), 'Falla')).rejects.toThrow(
        'QuotaExceededError',
      )
    } finally {
      control.putClip = realPutClip
    }

    expect(lib.localVoices.value).toEqual([])
    expect(await listVoices()).toEqual([])
  })

  it('si la limpieza de deleteVoice también falla, importZip rechaza con el error original (no con el de la limpieza)', async () => {
    const lib = useVoiceLibrary()
    const realPutClip = control.putClip
    const realDeleteVoice = control.deleteVoice
    let calls = 0
    control.putClip = async (voiceId, number, blob) => {
      calls++
      if (calls === 40) throw new Error('QuotaExceededError')
      return realPutClip(voiceId, number, blob)
    }
    // La misma cuota que hizo fallar putClip probablemente también hace
    // fallar la limpieza (deleteVoice también escribe en IndexedDB).
    control.deleteVoice = async () => {
      throw new Error('la limpieza también falló')
    }

    try {
      await expect(lib.importZip(await fullZip(), 'Falla')).rejects.toThrow('QuotaExceededError')
    } finally {
      control.putClip = realPutClip
      control.deleteVoice = realDeleteVoice
    }
  })

  it('gana el refresh que empezó último, aunque termine antes que uno anterior', async () => {
    const lib = useVoiceLibrary()
    const realListVoices = control.listVoices
    const realListClipNumbers = control.listClipNumbers
    const draftVoice = { id: DRAFT_VOICE_ID, name: 'Mi voz', createdAt: 0 }

    let resolveStale!: () => void
    const staleGate = new Promise<void>((resolve) => {
      resolveStale = resolve
    })

    let call = 0
    control.listVoices = async () => {
      call++
      if (call === 1) {
        await staleGate
        return [draftVoice]
      }
      return [draftVoice, { id: 'voice-2', name: 'Nueva', createdAt: 999 }]
    }
    control.listClipNumbers = async () => []

    try {
      const stale = lib.refresh() // arranca primero, queda bloqueado
      const fresh = lib.refresh() // arranca después, no espera nada
      await fresh
      resolveStale() // recién ahora deja terminar al que arrancó primero
      await stale
    } finally {
      control.listVoices = realListVoices
      control.listClipNumbers = realListClipNumbers
    }

    expect(lib.localVoices.value.map((v) => v.id)).toEqual([DRAFT_VOICE_ID, 'voice-2'])
  })

  it('invalida la url cacheada al regrabar un clip existente', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(3, blobFor('tres'))
    const first = await lib.getClipUrl(DRAFT_VOICE_ID, 3)

    await lib.saveDraftClip(3, blobFor('tres-regrabado'))
    const second = await lib.getClipUrl(DRAFT_VOICE_ID, 3)

    expect(first).toBeTypeOf('string')
    expect(second).toBeTypeOf('string')
    expect(second).not.toBe(first)
  })

  it('revoca las urls cacheadas de una voz al eliminarla', async () => {
    const lib = useVoiceLibrary()
    const id = await lib.importZip(await fullZip(), 'Tía Marta')
    const url = await lib.getClipUrl(id, 1)
    expect(url).toBeTypeOf('string')

    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL')
    await lib.removeVoice(id)

    expect(revokeSpy).toHaveBeenCalledWith(url)
    revokeSpy.mockRestore()
  })

  it('ordena las voces no-borrador por createdAt ascendente, no por id', async () => {
    const lib = useVoiceLibrary()
    await putVoice({ id: 'voice-b', name: 'Más antigua', createdAt: 100 })
    await putVoice({ id: 'voice-a', name: 'Más nueva', createdAt: 200 })

    await lib.refresh()

    expect(lib.localVoices.value.map((v) => v.name)).toEqual(['Más antigua', 'Más nueva'])
  })
})
