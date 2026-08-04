import { describe, it, expect, beforeEach } from 'vitest'
import {
  DRAFT_VOICE_ID,
  putClip,
  getClip,
  listClipNumbers,
  deleteClip,
  putVoice,
  getVoice,
  listVoices,
  deleteVoice,
  closeDb,
} from '../voiceStorage'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

async function wipe() {
  closeDb()
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('bingo-voices')
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

describe('voiceStorage', () => {
  beforeEach(wipe)

  it('guarda y recupera un clip', async () => {
    await putClip(DRAFT_VOICE_ID, 7, blobFor('siete'))
    const clip = await getClip(DRAFT_VOICE_ID, 7)
    expect(clip).not.toBeNull()
    expect(await clip!.text()).toBe('siete')
  })

  it('devuelve null para un clip que no existe', async () => {
    expect(await getClip(DRAFT_VOICE_ID, 42)).toBeNull()
  })

  it('sobrescribe un clip existente', async () => {
    await putClip(DRAFT_VOICE_ID, 7, blobFor('viejo'))
    await putClip(DRAFT_VOICE_ID, 7, blobFor('nuevo'))
    const clip = await getClip(DRAFT_VOICE_ID, 7)
    expect(await clip!.text()).toBe('nuevo')
    expect(await listClipNumbers(DRAFT_VOICE_ID)).toEqual([7])
  })

  it('lista los números de una voz en orden ascendente', async () => {
    await putClip(DRAFT_VOICE_ID, 30, blobFor('a'))
    await putClip(DRAFT_VOICE_ID, 2, blobFor('b'))
    await putClip(DRAFT_VOICE_ID, 11, blobFor('c'))
    expect(await listClipNumbers(DRAFT_VOICE_ID)).toEqual([2, 11, 30])
  })

  it('no mezcla clips de voces distintas', async () => {
    await putClip(DRAFT_VOICE_ID, 5, blobFor('borrador'))
    await putClip('otra', 5, blobFor('otra'))
    expect(await (await getClip(DRAFT_VOICE_ID, 5))!.text()).toBe('borrador')
    expect(await listClipNumbers('otra')).toEqual([5])
  })

  it('borra un clip puntual', async () => {
    await putClip(DRAFT_VOICE_ID, 5, blobFor('x'))
    await deleteClip(DRAFT_VOICE_ID, 5)
    expect(await getClip(DRAFT_VOICE_ID, 5)).toBeNull()
  })

  it('guarda, recupera y lista voces', async () => {
    await putVoice({ id: 'v1', name: 'Tía Marta', createdAt: 1 })
    await putVoice({ id: 'v2', name: 'Abuelo', createdAt: 2 })
    expect((await getVoice('v1'))!.name).toBe('Tía Marta')
    expect((await listVoices()).map((v) => v.id).sort()).toEqual(['v1', 'v2'])
  })

  it('devuelve null para una voz que no existe', async () => {
    expect(await getVoice('fantasma')).toBeNull()
  })

  it('borrar una voz elimina también sus clips', async () => {
    await putVoice({ id: 'v1', name: 'Tía Marta', createdAt: 1 })
    await putClip('v1', 1, blobFor('uno'))
    await putClip('v1', 2, blobFor('dos'))
    await putClip('v2', 1, blobFor('ajeno'))

    await deleteVoice('v1')

    expect(await getVoice('v1')).toBeNull()
    expect(await listClipNumbers('v1')).toEqual([])
    expect(await listClipNumbers('v2')).toEqual([1])
  })
})
