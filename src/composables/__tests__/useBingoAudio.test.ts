import { describe, it, expect, beforeEach } from 'vitest'
import { useBingoAudio } from '../useBingoAudio'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb } from '../voiceStorage'
import { buildVoiceZip, TOTAL_NUMBERS } from '../voiceZip'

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
})
