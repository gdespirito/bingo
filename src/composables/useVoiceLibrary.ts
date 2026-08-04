import { ref, type Ref } from 'vue'
import {
  DRAFT_VOICE_ID,
  deleteClip,
  deleteVoice,
  getClip,
  getVoice,
  listClipNumbers,
  listVoices,
  putClip,
  putVoice,
  type StoredVoice,
} from './voiceStorage'
import { TOTAL_NUMBERS, buildVoiceZip, parseVoiceZip } from './voiceZip'

export const DRAFT_DEFAULT_NAME = 'Mi voz'

export interface LocalVoice {
  id: string
  name: string
  count: number
  complete: boolean
  isDraft: boolean
}

const localVoices: Ref<LocalVoice[]> = ref([])
const draftNumbers: Ref<number[]> = ref([])

// Los object URL se cachean por clip: crear uno nuevo en cada reproducción
// filtra memoria hasta que se recargue la página.
const urlCache = new Map<string, string>()

function urlKey(voiceId: string, number: number): string {
  return `${voiceId}:${number}`
}

function revokeVoiceUrls(voiceId: string): void {
  for (const [key, url] of urlCache) {
    if (key.startsWith(`${voiceId}:`)) {
      URL.revokeObjectURL(url)
      urlCache.delete(key)
    }
  }
}

async function toLocalVoice(voice: StoredVoice): Promise<LocalVoice> {
  const numbers = await listClipNumbers(voice.id)
  return {
    id: voice.id,
    name: voice.name,
    count: numbers.length,
    complete: numbers.length === TOTAL_NUMBERS,
    isDraft: voice.id === DRAFT_VOICE_ID,
  }
}

async function refresh(): Promise<void> {
  const stored = await listVoices()
  const mapped = await Promise.all(stored.map(toLocalVoice))
  mapped.sort((a, b) => {
    if (a.isDraft) return -1
    if (b.isDraft) return 1
    return 0
  })
  localVoices.value = mapped
  draftNumbers.value = await listClipNumbers(DRAFT_VOICE_ID)
}

async function ensureDraftVoice(): Promise<void> {
  if (await getVoice(DRAFT_VOICE_ID)) return
  await putVoice({ id: DRAFT_VOICE_ID, name: DRAFT_DEFAULT_NAME, createdAt: 0 })
}

async function saveDraftClip(number: number, blob: Blob): Promise<void> {
  await ensureDraftVoice()
  await putClip(DRAFT_VOICE_ID, number, blob)
  const key = urlKey(DRAFT_VOICE_ID, number)
  const stale = urlCache.get(key)
  if (stale) {
    URL.revokeObjectURL(stale)
    urlCache.delete(key)
  }
  await refresh()
}

async function deleteDraftClip(number: number): Promise<void> {
  await deleteClip(DRAFT_VOICE_ID, number)
  const key = urlKey(DRAFT_VOICE_ID, number)
  const stale = urlCache.get(key)
  if (stale) {
    URL.revokeObjectURL(stale)
    urlCache.delete(key)
  }
  await refresh()
}

async function getClipUrl(voiceId: string, number: number): Promise<string | null> {
  const key = urlKey(voiceId, number)
  const cached = urlCache.get(key)
  if (cached) return cached

  const blob = await getClip(voiceId, number)
  if (!blob) return null

  const url = URL.createObjectURL(blob)
  urlCache.set(key, url)
  return url
}

// El zip se valida entero antes de escribir nada: una importación fallida no
// puede dejar una voz a medias en la base.
async function importZip(file: Blob, name: string): Promise<string> {
  const clips = await parseVoiceZip(file)
  const id = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  await putVoice({ id, name, createdAt: Date.now() })
  for (const [number, blob] of clips) await putClip(id, number, blob)

  await refresh()
  return id
}

async function exportVoiceZip(
  voiceId: string,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const numbers = await listClipNumbers(voiceId)
  const clips = new Map<number, Blob>()
  for (const n of numbers) {
    const blob = await getClip(voiceId, n)
    if (blob) clips.set(n, blob)
  }
  return buildVoiceZip(clips, onProgress)
}

async function renameVoice(voiceId: string, name: string): Promise<void> {
  const stored = await getVoice(voiceId)
  if (!stored) return
  await putVoice({ ...stored, name })
  await refresh()
}

async function removeVoice(voiceId: string): Promise<void> {
  revokeVoiceUrls(voiceId)
  await deleteVoice(voiceId)
  await refresh()
}

export function resetForTests(): void {
  for (const url of urlCache.values()) URL.revokeObjectURL(url)
  urlCache.clear()
  localVoices.value = []
  draftNumbers.value = []
}

export function useVoiceLibrary() {
  return {
    localVoices,
    draftNumbers,
    refresh,
    saveDraftClip,
    deleteDraftClip,
    getClipUrl,
    importZip,
    exportVoiceZip,
    renameVoice,
    removeVoice,
    resetForTests,
  }
}
