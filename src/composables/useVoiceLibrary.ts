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

// Único punto que invalida la url cacheada de un clip puntual. urlCache tiene
// varios sitios de mutación; un cuarto que olvide revocar reintroduce el bug
// de audio rancio (el juego seguiría sonando la toma vieja después de
// regrabar o borrar un clip).
function revokeClipUrl(voiceId: string, number: number): void {
  const key = urlKey(voiceId, number)
  const stale = urlCache.get(key)
  if (stale) {
    URL.revokeObjectURL(stale)
    urlCache.delete(key)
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

// Se ordena sobre StoredVoice (que trae createdAt) y no sobre LocalVoice: el
// orden "por antigüedad" tiene que depender de la fecha real, no del id que
// listVoices() devuelva primero.
function sortByAge(voices: StoredVoice[]): StoredVoice[] {
  return [...voices].sort((a, b) => {
    const aDraft = a.id === DRAFT_VOICE_ID
    const bDraft = b.id === DRAFT_VOICE_ID
    if (aDraft) return -1
    if (bDraft) return 1
    return a.createdAt - b.createdAt
  })
}

// Cada mutación dispara un refresh(), y dos pueden solaparse. Un contador de
// generación asegura que gane el refresh que empezó último (el que ve el
// estado más reciente), sin importar cuál termine último.
let refreshGeneration = 0

async function refresh(): Promise<void> {
  const generation = ++refreshGeneration
  const stored = await listVoices()
  const sorted = sortByAge(stored)
  const mapped = await Promise.all(sorted.map(toLocalVoice))
  const draftNums = await listClipNumbers(DRAFT_VOICE_ID)

  if (generation !== refreshGeneration) return
  localVoices.value = mapped
  draftNumbers.value = draftNums
}

async function ensureDraftVoice(): Promise<void> {
  if (await getVoice(DRAFT_VOICE_ID)) return
  await putVoice({ id: DRAFT_VOICE_ID, name: DRAFT_DEFAULT_NAME, createdAt: 0 })
}

async function saveDraftClip(number: number, blob: Blob): Promise<void> {
  await ensureDraftVoice()
  await putClip(DRAFT_VOICE_ID, number, blob)
  revokeClipUrl(DRAFT_VOICE_ID, number)
  await refresh()
}

async function deleteDraftClip(number: number): Promise<void> {
  await deleteClip(DRAFT_VOICE_ID, number)
  revokeClipUrl(DRAFT_VOICE_ID, number)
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

// El zip se valida entero antes de escribir nada: una importación fallida en
// la validación no deja rastro. Pero putClip también puede fallar a mitad del
// loop (p. ej. cuota de almacenamiento excedida al guardar 75 blobs), y ahí sí
// quedaría una voz huérfana e incompleta si no se revierte explícitamente.
async function importZip(file: Blob, name: string): Promise<string> {
  const clips = await parseVoiceZip(file)
  const id = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  await putVoice({ id, name, createdAt: Date.now() })
  try {
    for (const [number, blob] of clips) await putClip(id, number, blob)
  } catch (err) {
    // La limpieza es best-effort: si deleteVoice también falla (p. ej. la
    // misma cuota que hizo fallar putClip), su rechazo no puede reemplazar
    // al error original — si no, un fallo de cuota terminaba mostrándose
    // como "ZIP inválido" en RecordView, que es el error equivocado.
    try {
      await deleteVoice(id)
    } catch {
      // ignorado a propósito: se prioriza el error original
    }
    throw err
  }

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
