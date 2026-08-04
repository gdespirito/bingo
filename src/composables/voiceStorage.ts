const DB_NAME = 'bingo-voices'
const DB_VERSION = 1
const CLIPS = 'clips'
const VOICES = 'voices'

export const DRAFT_VOICE_ID = '__draft__'

export interface StoredVoice {
  id: string
  name: string
  createdAt: number
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(VOICES)) {
        db.createObjectStore(VOICES, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(CLIPS)) {
        const clips = db.createObjectStore(CLIPS, { keyPath: ['voiceId', 'number'] })
        clips.createIndex('byVoice', 'voiceId')
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

// Los tests borran la base entre casos y una conexión abierta bloquea el delete.
export function closeDb(): void {
  if (!dbPromise) return
  const pending = dbPromise
  dbPromise = null
  pending.then((db) => db.close()).catch(() => {})
}

function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode)
        const req = run(transaction.objectStore(store))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

interface ClipRow {
  voiceId: string
  number: number
  blob: Blob
}

export async function putClip(voiceId: string, number: number, blob: Blob): Promise<void> {
  await tx<IDBValidKey>(CLIPS, 'readwrite', (s) => s.put({ voiceId, number, blob } as ClipRow))
}

export async function getClip(voiceId: string, number: number): Promise<Blob | null> {
  const row = await tx<ClipRow | undefined>(CLIPS, 'readonly', (s) => s.get([voiceId, number]))
  return row?.blob ?? null
}

export async function listClipNumbers(voiceId: string): Promise<number[]> {
  const rows = await tx<ClipRow[]>(CLIPS, 'readonly', (s) =>
    s.index('byVoice').getAll(IDBKeyRange.only(voiceId)),
  )
  return rows.map((r) => r.number).sort((a, b) => a - b)
}

export async function deleteClip(voiceId: string, number: number): Promise<void> {
  await tx<undefined>(CLIPS, 'readwrite', (s) => s.delete([voiceId, number]))
}

export async function putVoice(voice: StoredVoice): Promise<void> {
  await tx<IDBValidKey>(VOICES, 'readwrite', (s) => s.put(voice))
}

export async function getVoice(id: string): Promise<StoredVoice | null> {
  const row = await tx<StoredVoice | undefined>(VOICES, 'readonly', (s) => s.get(id))
  return row ?? null
}

export async function listVoices(): Promise<StoredVoice[]> {
  return tx<StoredVoice[]>(VOICES, 'readonly', (s) => s.getAll())
}

export async function deleteVoice(id: string): Promise<void> {
  const numbers = await listClipNumbers(id)
  for (const n of numbers) await deleteClip(id, n)
  await tx<undefined>(VOICES, 'readwrite', (s) => s.delete(id))
}
