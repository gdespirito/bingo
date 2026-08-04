# Voces locales en la SPA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que las grabaciones de `/grabar` sobrevivan a recargas, se puedan importar desde un ZIP y se puedan elegir como voz del juego.

**Architecture:** Una capa de persistencia en IndexedDB dividida en tres archivos con responsabilidades separadas — `voiceStorage.ts` (primitivas de IndexedDB, sin Vue), `voiceZip.ts` (funciones puras de ZIP) y `useVoiceLibrary.ts` (capa reactiva que las une). `useAudioRecorder` y `useBingoAudio` pasan a consumir esa capa. Ningún otro archivo toca IndexedDB.

**Tech Stack:** Vue 3 (`<script setup>`, Composition API), TypeScript, JSZip, Vitest + happy-dom, `fake-indexeddb` para los tests.

## Global Constraints

- Los clips se guardan como `Blob` de `audio/webm;codecs=opus`, igual que hoy.
- Dentro del ZIP los archivos se llaman `N.webm` con `N` de 1 a 75, sin ceros a la izquierda. Este formato ya está en uso en los packs publicados en `storage.freshwork.dev` y **no puede cambiar**: un ZIP exportado hoy tiene que seguir importándose mañana.
- Una voz local solo es seleccionable en el juego si tiene los 75 clips.
- La app tiene que seguir funcionando sin red: nada de lo que hace este plan depende de un backend.
- UI en español de Chile, sin voseo.
- Commits en Conventional Commits, subject en minúscula e imperativo.
- No se rompe la API pública de `useBingoState`; los tests existentes en `src/**/__tests__/` tienen que seguir pasando.

---

### Task 1: Primitivas de IndexedDB

**Files:**
- Create: `src/composables/voiceStorage.ts`
- Test: `src/composables/__tests__/voiceStorage.test.ts`
- Modify: `package.json` (agregar `fake-indexeddb` a devDependencies)
- Modify: `src/__tests__/setup.ts` (registrar el shim de IndexedDB)

**Interfaces:**
- Consumes: nada.
- Produces:
  - `DRAFT_VOICE_ID: '__draft__'`
  - `interface StoredVoice { id: string; name: string; createdAt: number }`
  - `putClip(voiceId: string, number: number, blob: Blob): Promise<void>`
  - `getClip(voiceId: string, number: number): Promise<Blob | null>`
  - `listClipNumbers(voiceId: string): Promise<number[]>` — orden ascendente
  - `deleteClip(voiceId: string, number: number): Promise<void>`
  - `putVoice(voice: StoredVoice): Promise<void>`
  - `getVoice(id: string): Promise<StoredVoice | null>`
  - `listVoices(): Promise<StoredVoice[]>`
  - `deleteVoice(id: string): Promise<void>` — borra la voz y todos sus clips
  - `closeDb(): void` — cierra la conexión cacheada (solo para tests)

- [ ] **Step 1: Instalar `fake-indexeddb`**

```bash
npm install --save-dev fake-indexeddb
```

- [ ] **Step 2: Registrar el shim en el setup de tests**

`fake-indexeddb/auto` instala `indexedDB` y `IDBKeyRange` en el global. Va al principio de `src/__tests__/setup.ts`, antes de cualquier otro import:

```ts
import 'fake-indexeddb/auto'
import { beforeEach, vi } from 'vitest'

// heic2any uses Web Workers which are not available in happy-dom
vi.mock('heic2any', () => ({ default: vi.fn() }))

beforeEach(() => {
  localStorage.clear()
})
```

- [ ] **Step 3: Escribir el test que falla**

`src/composables/__tests__/voiceStorage.test.ts`:

```ts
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
```

- [ ] **Step 4: Correr el test para verificar que falla**

Run: `npx vitest run src/composables/__tests__/voiceStorage.test.ts`
Expected: FAIL — no existe el módulo `../voiceStorage`.

- [ ] **Step 5: Implementar `voiceStorage.ts`**

La conexión se cachea en una promesa a nivel de módulo para no reabrir la base en cada llamada. El store de clips usa clave compuesta `[voiceId, number]` y un índice `byVoice` que permite borrar todos los clips de una voz sin recorrer la base entera.

```ts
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
```

- [ ] **Step 6: Correr los tests para verificar que pasan**

Run: `npx vitest run src/composables/__tests__/voiceStorage.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 7: Verificar que no se rompió nada más**

Run: `npm test && npm run type-check`
Expected: todo verde.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json src/__tests__/setup.ts src/composables/voiceStorage.ts src/composables/__tests__/voiceStorage.test.ts
git commit -m "feat(voces): agregar capa de persistencia en indexeddb"
```

---

### Task 2: Lectura y escritura de ZIP

**Files:**
- Create: `src/composables/voiceZip.ts`
- Test: `src/composables/__tests__/voiceZip.test.ts`

**Interfaces:**
- Consumes: nada (JSZip se importa dinámicamente, igual que en el `exportZip` actual).
- Produces:
  - `TOTAL_NUMBERS: 75`
  - `class IncompleteVoiceZipError extends Error { readonly missing: number[] }`
  - `parseVoiceZip(file: Blob): Promise<Map<number, Blob>>` — lanza `IncompleteVoiceZipError` si falta algún número
  - `buildVoiceZip(clips: Map<number, Blob>, onProgress?: (percent: number) => void): Promise<Blob>`

- [ ] **Step 1: Escribir el test que falla**

`src/composables/__tests__/voiceZip.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import JSZip from 'jszip'
import { parseVoiceZip, buildVoiceZip, IncompleteVoiceZipError, TOTAL_NUMBERS } from '../voiceZip'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

function fullClips(): Map<number, Blob> {
  const clips = new Map<number, Blob>()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) clips.set(n, blobFor(`n${n}`))
  return clips
}

async function zipOf(names: string[]): Promise<Blob> {
  const zip = new JSZip()
  for (const name of names) zip.file(name, `contenido de ${name}`)
  return zip.generateAsync({ type: 'blob' })
}

function allNames(): string[] {
  return Array.from({ length: TOTAL_NUMBERS }, (_, i) => `${i + 1}.webm`)
}

describe('voiceZip', () => {
  it('exporta e importa el mismo contenido (ida y vuelta)', async () => {
    const zip = await buildVoiceZip(fullClips())
    const parsed = await parseVoiceZip(zip)

    expect(parsed.size).toBe(TOTAL_NUMBERS)
    expect(await parsed.get(1)!.text()).toBe('n1')
    expect(await parsed.get(75)!.text()).toBe('n75')
  })

  it('exporta los archivos con el nombre N.webm sin ceros a la izquierda', async () => {
    const zip = await buildVoiceZip(fullClips())
    const names = Object.keys(await JSZip.loadAsync(zip).then((z) => z.files))
    expect(names).toContain('1.webm')
    expect(names).toContain('75.webm')
    expect(names).not.toContain('01.webm')
  })

  it('informa el progreso de 0 a 100 al exportar', async () => {
    const seen: number[] = []
    await buildVoiceZip(fullClips(), (p) => seen.push(p))
    expect(seen.length).toBeGreaterThan(0)
    expect(Math.max(...seen)).toBe(100)
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0)
  })

  it('lanza IncompleteVoiceZipError listando los números faltantes', async () => {
    const names = allNames().filter((n) => n !== '3.webm' && n !== '47.webm')
    const zip = await zipOf(names)

    await expect(parseVoiceZip(zip)).rejects.toThrow(IncompleteVoiceZipError)
    await expect(parseVoiceZip(zip)).rejects.toMatchObject({ missing: [3, 47] })
  })

  it('acepta un zip que trae los archivos dentro de una carpeta', async () => {
    const zip = await zipOf(allNames().map((n) => `mi-voz/${n}`))
    const parsed = await parseVoiceZip(zip)
    expect(parsed.size).toBe(TOTAL_NUMBERS)
  })

  it('ignora archivos que no son N.webm', async () => {
    const zip = await zipOf([...allNames(), 'README.txt', 'notas.md'])
    const parsed = await parseVoiceZip(zip)
    expect(parsed.size).toBe(TOTAL_NUMBERS)
  })

  it('ignora números fuera del rango 1-75', async () => {
    const zip = await zipOf([...allNames(), '0.webm', '76.webm'])
    const parsed = await parseVoiceZip(zip)
    expect(parsed.size).toBe(TOTAL_NUMBERS)
    expect(parsed.has(76)).toBe(false)
  })

  it('un zip vacío reporta los 75 números como faltantes', async () => {
    const zip = await zipOf([])
    await expect(parseVoiceZip(zip)).rejects.toMatchObject({ missing: expect.arrayContaining([1, 75]) })
  })
})
```

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `npx vitest run src/composables/__tests__/voiceZip.test.ts`
Expected: FAIL — no existe el módulo `../voiceZip`.

- [ ] **Step 3: Implementar `voiceZip.ts`**

```ts
export const TOTAL_NUMBERS = 75

export class IncompleteVoiceZipError extends Error {
  readonly missing: number[]

  constructor(missing: number[]) {
    super(`Al ZIP le faltan ${missing.length} números`)
    this.name = 'IncompleteVoiceZipError'
    this.missing = missing
  }
}

// Se acepta que los archivos vengan dentro de una carpeta: mucha gente comprime
// el directorio en vez de su contenido.
function numberFromEntry(path: string): number | null {
  const base = path.split('/').pop() ?? ''
  const match = /^(\d+)\.webm$/i.exec(base)
  if (!match) return null
  const n = Number(match[1])
  return n >= 1 && n <= TOTAL_NUMBERS ? n : null
}

export async function parseVoiceZip(file: Blob): Promise<Map<number, Blob>> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(file)

  const clips = new Map<number, Blob>()
  const entries = Object.values(zip.files).filter((e) => !e.dir)
  for (const entry of entries) {
    const n = numberFromEntry(entry.name)
    if (n === null) continue
    clips.set(n, await entry.async('blob'))
  }

  const missing: number[] = []
  for (let n = 1; n <= TOTAL_NUMBERS; n++) {
    if (!clips.has(n)) missing.push(n)
  }
  if (missing.length > 0) throw new IncompleteVoiceZipError(missing)

  return clips
}

export async function buildVoiceZip(
  clips: Map<number, Blob>,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()

  const entries = Array.from(clips.entries()).sort((a, b) => a[0] - b[0])
  for (let i = 0; i < entries.length; i++) {
    const [num, blob] = entries[i]!
    zip.file(`${num}.webm`, blob)
    onProgress?.(Math.round(((i + 1) / entries.length) * 80))
  }

  const content = await zip.generateAsync({ type: 'blob' }, (meta) => {
    onProgress?.(80 + Math.round((meta.percent / 100) * 20))
  })
  onProgress?.(100)
  return content
}
```

- [ ] **Step 4: Correr los tests para verificar que pasan**

Run: `npx vitest run src/composables/__tests__/voiceZip.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add src/composables/voiceZip.ts src/composables/__tests__/voiceZip.test.ts
git commit -m "feat(voces): agregar lectura y escritura de zip de voz"
```

---

### Task 3: Biblioteca de voces reactiva

**Files:**
- Create: `src/composables/useVoiceLibrary.ts`
- Test: `src/composables/__tests__/useVoiceLibrary.test.ts`

**Interfaces:**
- Consumes: todo lo de `voiceStorage.ts` y `voiceZip.ts` (Tasks 1 y 2).
- Produces: `useVoiceLibrary()` con estado a nivel de módulo (singleton, mismo patrón que `useBingoAudio.ts`):
  - `interface LocalVoice { id: string; name: string; count: number; complete: boolean; isDraft: boolean }`
  - `localVoices: Ref<LocalVoice[]>` — el borrador primero, después las importadas por antigüedad
  - `draftNumbers: Ref<number[]>`
  - `refresh(): Promise<void>`
  - `saveDraftClip(number: number, blob: Blob): Promise<void>`
  - `deleteDraftClip(number: number): Promise<void>`
  - `getClipUrl(voiceId: string, number: number): Promise<string | null>`
  - `importZip(file: Blob, name: string): Promise<string>` — devuelve el id nuevo; propaga `IncompleteVoiceZipError`
  - `exportVoiceZip(voiceId: string, onProgress?: (p: number) => void): Promise<Blob>`
  - `renameVoice(voiceId: string, name: string): Promise<void>`
  - `removeVoice(voiceId: string): Promise<void>`
  - `resetForTests(): void`

**Notas de diseño:**
- El borrador (`DRAFT_VOICE_ID`) se crea solo, con nombre `'Mi voz'`, al guardarse su primer clip. Nunca se crea vacío.
- `getClipUrl` cachea los object URL en un `Map` a nivel de módulo, para no crear uno nuevo en cada reproducción. `removeVoice` revoca los de esa voz.
- `resetForTests` limpia el caché de URLs y el estado reactivo; existe porque el estado es de módulo y persiste entre casos.

- [ ] **Step 1: Escribir el test que falla**

`src/composables/__tests__/useVoiceLibrary.test.ts`:

```ts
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
```

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `npx vitest run src/composables/__tests__/useVoiceLibrary.test.ts`
Expected: FAIL — no existe el módulo `../useVoiceLibrary`.

- [ ] **Step 3: Implementar `useVoiceLibrary.ts`**

```ts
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
```

- [ ] **Step 4: Correr los tests para verificar que pasan**

Run: `npx vitest run src/composables/__tests__/useVoiceLibrary.test.ts`
Expected: PASS, 13 tests.

- [ ] **Step 5: Correr la suite completa**

Run: `npm test && npm run type-check`
Expected: todo verde.

- [ ] **Step 6: Commit**

```bash
git add src/composables/useVoiceLibrary.ts src/composables/__tests__/useVoiceLibrary.test.ts
git commit -m "feat(voces): agregar biblioteca reactiva de voces locales"
```

---

### Task 4: El grabador persiste en el borrador

**Files:**
- Modify: `src/composables/useAudioRecorder.ts` (reescritura casi total del manejo de estado)
- Modify: `src/views/RecordView.vue` (solo el uso de `exportZip`, si cambia la firma)
- Test: `src/composables/__tests__/useAudioRecorder.test.ts` (nuevo)

**Interfaces:**
- Consumes: `useVoiceLibrary()` (Task 3), `buildVoiceZip` (Task 2).
- Produces: `useAudioRecorder()` con la misma forma que hoy, salvo estos cambios:
  - `Recording` pierde el campo `duration` (no lo usa nadie) y pasa a ser `{ url: string }`
  - `recordings: Ref<Map<number, Recording>>` se hidrata desde IndexedDB al montar
  - se elimina el listener de `beforeunload`
  - `exportZip()` mantiene la firma `(): Promise<void>` y sigue disparando la descarga
  - se agrega `storageError: Ref<string>` — mensaje cuando el navegador rechaza el guardado (cuota llena)

**Nota de diseño:** hoy `recordings` guarda el `Blob` y un object URL propio. Con la persistencia, la fuente de verdad pasa a ser IndexedDB y `recordings` queda solo como índice para la UI: qué números están grabados y con qué URL reproducirlos. Antes de escribir código, verificá con `grep -rn "duration" src/` que efectivamente nadie lo consume.

- [ ] **Step 1: Escribir el test que falla**

`src/composables/__tests__/useAudioRecorder.test.ts`. No se testea `MediaRecorder` (no existe en happy-dom); se testea lo que sí es lógica propia: hidratación, borrado, avance automático y navegación.

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { useAudioRecorder } from '../useAudioRecorder'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb } from '../voiceStorage'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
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

// El composable usa onMounted, así que necesita vivir dentro de un componente.
function mountRecorder() {
  let api!: ReturnType<typeof useAudioRecorder>
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useAudioRecorder()
        return () => null
      },
    }),
  )
  return { api, wrapper }
}

async function flush() {
  await new Promise((r) => setTimeout(r, 0))
  await new Promise((r) => setTimeout(r, 0))
}

describe('useAudioRecorder', () => {
  beforeEach(wipe)

  it('parte sin grabaciones', async () => {
    const { api } = mountRecorder()
    await flush()
    expect(api.recordedCount.value).toBe(0)
    expect(api.currentNumber.value).toBe(1)
  })

  it('hidrata las grabaciones guardadas al montar', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(4, blobFor('cuatro'))
    await lib.saveDraftClip(8, blobFor('ocho'))

    const { api } = mountRecorder()
    await flush()

    expect(api.recordedCount.value).toBe(2)
    expect(api.recordings.value.has(4)).toBe(true)
    expect(api.recordings.value.has(8)).toBe(true)
  })

  it('borrar una grabación la saca de indexeddb', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(4, blobFor('cuatro'))

    const { api } = mountRecorder()
    await flush()
    await api.deleteRecording(4)

    expect(api.recordings.value.has(4)).toBe(false)
    await lib.refresh()
    expect(lib.draftNumbers.value).toEqual([])
  })

  it('goToNumber acepta el rango 1-75 y rechaza fuera de rango', async () => {
    const { api } = mountRecorder()
    await flush()

    api.goToNumber(75)
    expect(api.currentNumber.value).toBe(75)
    api.goToNumber(76)
    expect(api.currentNumber.value).toBe(75)
    api.goToNumber(0)
    expect(api.currentNumber.value).toBe(75)
  })

  it('parte sin error de almacenamiento', async () => {
    const { api } = mountRecorder()
    await flush()
    expect(api.storageError.value).toBe('')
  })
})
```

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `npx vitest run src/composables/__tests__/useAudioRecorder.test.ts`
Expected: FAIL — hoy no hidrata desde IndexedDB, así que el test de hidratación falla con `recordedCount === 0`.

- [ ] **Step 3: Reescribir `useAudioRecorder.ts`**

```ts
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useVoiceLibrary } from './useVoiceLibrary'
import { TOTAL_NUMBERS, buildVoiceZip } from './voiceZip'

export interface Recording {
  url: string
}

export function useAudioRecorder() {
  const library = useVoiceLibrary()
  const recordings = ref<Map<number, Recording>>(new Map())
  const currentNumber = ref(1)
  const status = ref<'idle' | 'recording' | 'exporting'>('idle')
  const exportProgress = ref(0)
  const storageError = ref('')

  let mediaRecorder: MediaRecorder | null = null
  let recordingChunks: Blob[] = []
  let stream: MediaStream | null = null

  const recordedCount = computed(() => recordings.value.size)

  async function hydrate() {
    await library.refresh()
    const map = new Map<number, Recording>()
    for (const n of library.draftNumbers.value) {
      const url = await library.getClipUrl('__draft__', n)
      if (url) map.set(n, { url })
    }
    recordings.value = map
  }

  async function startRecording() {
    if (status.value !== 'idle') return
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
      recordingChunks = []
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordingChunks.push(e.data)
      }
      mediaRecorder.onstop = () => {
        const blob = new Blob(recordingChunks, { type: 'audio/webm;codecs=opus' })
        const target = currentNumber.value

        stream?.getTracks().forEach((t) => t.stop())
        stream = null

        void persistClip(target, blob)
      }
      mediaRecorder.start()
      status.value = 'recording'
    } catch {
      status.value = 'idle'
    }
  }

  // Si el navegador se queda sin cuota, el clip recién grabado se pierde. Se
  // muestra en pantalla en vez de fallar en silencio, porque lo único que salva
  // el trabajo hecho hasta ahí es exportar el ZIP.
  async function persistClip(number: number, blob: Blob) {
    try {
      await library.saveDraftClip(number, blob)
      storageError.value = ''
    } catch {
      storageError.value =
        'No se pudo guardar la grabación: el navegador se quedó sin espacio. Exporta el ZIP para no perder lo que llevas.'
      return
    }

    const url = await library.getClipUrl(DRAFT_VOICE_ID, number)
    if (url) {
      const updated = new Map(recordings.value)
      updated.set(number, { url })
      recordings.value = updated
    }
    autoAdvance()
  }

  function stopRecording() {
    if (status.value !== 'recording' || !mediaRecorder) return
    mediaRecorder.stop()
    status.value = 'idle'
  }

  function toggleRecording() {
    if (status.value === 'recording') stopRecording()
    else if (status.value === 'idle') startRecording()
  }

  function autoAdvance() {
    for (let offset = 1; offset <= TOTAL_NUMBERS; offset++) {
      const next = ((currentNumber.value - 1 + offset) % TOTAL_NUMBERS) + 1
      if (!recordings.value.has(next)) {
        currentNumber.value = next
        return
      }
    }
  }

  function goToNumber(n: number) {
    if (n >= 1 && n <= TOTAL_NUMBERS && status.value !== 'recording') {
      currentNumber.value = n
    }
  }

  function playRecording(n: number) {
    const rec = recordings.value.get(n)
    if (rec) new Audio(rec.url).play().catch(() => {})
  }

  async function deleteRecording(n: number) {
    await library.deleteDraftClip(n)
    const updated = new Map(recordings.value)
    updated.delete(n)
    recordings.value = updated
  }

  async function exportZip() {
    if (recordings.value.size === 0 || status.value === 'exporting') return
    status.value = 'exporting'
    exportProgress.value = 0

    const content = await library.exportVoiceZip('__draft__', (p) => {
      exportProgress.value = p
    })

    const url = URL.createObjectURL(content)
    const a = document.createElement('a')
    a.href = url
    a.download = 'bingo-audio.zip'
    a.click()
    URL.revokeObjectURL(url)

    status.value = 'idle'
  }

  function isInputFocused(): boolean {
    const tag = document.activeElement?.tagName?.toLowerCase()
    return tag === 'input' || tag === 'textarea' || tag === 'select'
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.code === 'Space' && !e.repeat && !isInputFocused()) {
      e.preventDefault()
      toggleRecording()
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeyDown)
    void hydrate()
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', onKeyDown)
    if (mediaRecorder && status.value === 'recording') mediaRecorder.stop()
    stream?.getTracks().forEach((t) => t.stop())
  })

  return {
    recordings,
    currentNumber,
    status,
    exportProgress,
    storageError,
    recordedCount,
    toggleRecording,
    goToNumber,
    playRecording,
    deleteRecording,
    exportZip,
  }
}
```

Importá `DRAFT_VOICE_ID` desde `./voiceStorage` y usalo en todas las llamadas a la biblioteca (`getClipUrl`, `exportVoiceZip`); el literal `'__draft__'` no debe aparecer en este archivo.

- [ ] **Step 4: Correr los tests para verificar que pasan**

Run: `npx vitest run src/composables/__tests__/useAudioRecorder.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Verificar la suite completa y los tipos**

Run: `npm test && npm run type-check`
Expected: todo verde. Si `src/views/__tests__/` falla por el cambio de `Recording`, ajustá el test — no la implementación.

- [ ] **Step 6: Commit**

```bash
git add src/composables/useAudioRecorder.ts src/composables/__tests__/useAudioRecorder.test.ts
git commit -m "feat(grabar): persistir las grabaciones en indexeddb"
```

---

### Task 5: El juego puede usar voces locales

**Files:**
- Modify: `src/composables/useBingoAudio.ts`
- Test: `src/composables/__tests__/useBingoAudio.test.ts` (nuevo)

**Interfaces:**
- Consumes: `useVoiceLibrary()` (Task 3).
- Produces: `useBingoAudio()` mantiene todo lo que ya expone, con estos cambios:
  - `interface Speaker { id: string; name: string; kind: 'remote' | 'local'; baseUrl?: string }`
  - `speakers` deja de ser un array y pasa a ser `ComputedRef<Speaker[]>` — remotas primero, después las locales completas
  - `remoteSpeakers: Speaker[]` se exporta como constante para el fallback
  - `playNumber` resuelve la URL según `kind`
  - `preloadAll` no precarga voces locales (ya están en disco): deja `preloadProgress` en 75 y corta

**Nota de diseño:** `speakers` pasa de array a `ComputedRef`, así que `BoardView.vue` sigue funcionando sin cambios (el `v-for` desenvuelve el ref igual), pero cualquier test que importe `speakers` como array hay que ajustarlo.

- [ ] **Step 1: Escribir el test que falla**

`src/composables/__tests__/useBingoAudio.test.ts`:

```ts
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
```

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `npx vitest run src/composables/__tests__/useBingoAudio.test.ts`
Expected: FAIL — hoy `speakers` es un array sin `.value` y sin `kind`.

- [ ] **Step 3: Modificar `useBingoAudio.ts`**

Cambios sobre el archivo actual, dejando intacto todo lo demás (persistencia en localStorage, cache de audio, `toggleSound`):

```ts
import { ref, computed, watch } from 'vue'
import { useVoiceLibrary } from './useVoiceLibrary'

export interface Speaker {
  id: string
  name: string
  kind: 'remote' | 'local'
  baseUrl?: string
}

const SOUND_KEY = 'bingo-sound-enabled'
const SPEAKER_KEY = 'bingo-speaker'

const BASE_URL = 'https://storage.freshwork.dev/bingo'

// Las cinco voces que vienen con la app. Siguen fijas acá a propósito: son el
// piso mínimo para que el juego suene aunque no haya red.
export const remoteSpeakers: Speaker[] = [
  { id: 'cristian', name: 'Cristian', kind: 'remote', baseUrl: `${BASE_URL}/cristian` },
  { id: 'camila', name: 'Camila', kind: 'remote', baseUrl: `${BASE_URL}/camila` },
  { id: 'catalina', name: 'Catalina', kind: 'remote', baseUrl: `${BASE_URL}/catalina` },
  { id: 'josefin', name: 'Josefin', kind: 'remote', baseUrl: `${BASE_URL}/josefin` },
  { id: 'esperanza', name: 'Esperanza', kind: 'remote', baseUrl: `${BASE_URL}/esperanza` },
]

const library = useVoiceLibrary()

const speakers = computed<Speaker[]>(() => [
  ...remoteSpeakers,
  ...library.localVoices.value
    .filter((v) => v.complete)
    .map((v) => ({ id: v.id, name: v.name, kind: 'local' as const })),
])
```

`selectedSpeakerId` mantiene la lógica de descartar un id guardado que ya no existe, pero ahora la valida contra `remoteSpeakers` al arrancar (las locales todavía no cargaron desde IndexedDB en ese momento):

```ts
const storedSpeakerId = localStorage.getItem(SPEAKER_KEY)
const selectedSpeakerId = ref<string>(
  storedSpeakerId && storedSpeakerId.length > 0 ? storedSpeakerId : remoteSpeakers[0]!.id,
)
```

`setSpeaker` valida contra la lista completa:

```ts
function setSpeaker(id: string) {
  if (!speakers.value.some((s) => s.id === id)) return
  selectedSpeakerId.value = id
  if (soundEnabled.value) preloadAll()
}
```

`loadAudio` resuelve según el tipo de voz:

```ts
async function loadAudio(speakerId: string, num: number): Promise<HTMLAudioElement | null> {
  const key = `${speakerId}:${num}`
  const cached = audioCache.get(key)
  if (cached) return cached

  const speaker = speakers.value.find((s) => s.id === speakerId)
  const src =
    speaker?.kind === 'local'
      ? await library.getClipUrl(speakerId, num)
      : `${speaker?.baseUrl ?? remoteSpeakers[0]!.baseUrl}/${num}.webm`
  if (!src) return null

  return new Promise((resolve) => {
    const audio = new Audio(src)
    audio.preload = 'auto'
    audio.addEventListener('canplaythrough', () => {
      audioCache.set(key, audio)
      resolve(audio)
    }, { once: true })
    audio.addEventListener('error', () => {
      audioCache.set(key, audio)
      resolve(audio)
    }, { once: true })
    audio.load()
  })
}
```

`preloadAll` corta temprano para voces locales, y `playNumber` tolera el `null`:

```ts
async function preloadAll() {
  if (isPreloading.value) return
  const id = selectedSpeakerId.value
  if (speakers.value.find((s) => s.id === id)?.kind === 'local') {
    // Ya están en disco: no hay nada que descargar.
    preloadProgress.value = 75
    return
  }
  // ...resto igual que hoy
}

async function playNumber(num: number) {
  if (!soundEnabled.value) return
  const audio = await loadAudio(selectedSpeakerId.value, num)
  if (!audio) return
  audio.currentTime = 0
  audio.play().catch(() => {})
}
```

El objeto que devuelve `useBingoAudio()` no cambia de forma: sigue exponiendo `soundEnabled`, `selectedSpeakerId`, `speakers`, `preloadProgress`, `isPreloading`, `toggleSound`, `setSpeaker` y `playNumber`. La única diferencia es que `speakers` ahora es un `ComputedRef`.

Al final del módulo, junto a la línea que ya hace `if (soundEnabled.value) preloadAll()`, agregá `void library.refresh()` para que las voces locales aparezcan apenas carga la app.

- [ ] **Step 4: Correr los tests para verificar que pasan**

Run: `npx vitest run src/composables/__tests__/useBingoAudio.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Verificar la suite completa y los tipos**

Run: `npm test && npm run type-check`
Expected: todo verde.

- [ ] **Step 6: Commit**

```bash
git add src/composables/useBingoAudio.ts src/composables/__tests__/useBingoAudio.test.ts
git commit -m "feat(audio): permitir usar voces locales en el juego"
```

---

### Task 6: Importar y administrar voces en `/grabar`

**Files:**
- Modify: `src/views/RecordView.vue`
- Test: `src/views/__tests__/RecordView.test.ts` (nuevo)

**Interfaces:**
- Consumes: `useVoiceLibrary()` (Task 3), `IncompleteVoiceZipError` (Task 2), `useAudioRecorder()` (Task 4).
- Produces: nada que consuman otras tareas.

**Qué se agrega a la vista**, debajo del botón de exportar que ya existe:

1. **Nombre de la voz** — input de texto ligado al nombre del borrador, que llama a `renameVoice(DRAFT_VOICE_ID, nombre)` al perder el foco. Placeholder `Mi voz`.
2. **Importar ZIP** — botón que dispara un `<input type="file" accept=".zip">` oculto. Pide el nombre con el mismo input de arriba o uno propio del formulario de importación; si el nombre viene vacío usa `Voz importada`.
3. **Error de importación** — al capturar `IncompleteVoiceZipError`, muestra los números faltantes. Si son más de 10, muestra los primeros 10 y `y N más`.
4. **Lista de voces importadas** — cada una con su nombre, `75/75`, y un botón de eliminar.
5. **Aviso de cuota agotada** — el `storageError` que expone `useAudioRecorder` (Task 4), renderizado arriba de la grilla para que se vea al tiro. Sumá `storageError` a lo que se desestructura de `useAudioRecorder()`.

Textos exactos (español de Chile, sin voseo):
- Botón: `Importar ZIP`
- Encabezado de la lista: `Mis voces`
- Error incompleto: `Al ZIP le faltan los números: 3, 47`
- Error genérico: `No se pudo leer el ZIP. ¿Seguro que es un archivo de voz del bingo?`
- Ayuda bajo el botón de exportar: `Guarda el ZIP para respaldar tu voz o importarla en otro dispositivo.`

- [ ] **Step 1: Escribir el test que falla**

`src/views/__tests__/RecordView.test.ts`:

```ts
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
    expect(wrapper.text()).toContain('Tía Marta')
    expect(wrapper.text()).toContain('75/75')
  })

  it('el contador refleja lo que ya está guardado', async () => {
    const lib = useVoiceLibrary()
    await lib.saveDraftClip(1, blobFor('uno'))
    await lib.saveDraftClip(2, blobFor('dos'))

    const wrapper = mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('2 / 75 grabados')
  })
})
```

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `npx vitest run src/views/__tests__/RecordView.test.ts`
Expected: FAIL — la vista todavía no dice `Importar ZIP`.

- [ ] **Step 3: Implementar los cambios en `RecordView.vue`**

En el `<script setup>`, sumar:

```ts
import { ref } from 'vue'
import { useVoiceLibrary } from '@/composables/useVoiceLibrary'
import { DRAFT_VOICE_ID } from '@/composables/voiceStorage'
import { IncompleteVoiceZipError } from '@/composables/voiceZip'

const { localVoices, importZip, removeVoice, renameVoice } = useVoiceLibrary()

const fileInput = ref<HTMLInputElement | null>(null)
const importError = ref('')
const importName = ref('')

const draftVoice = computed(() => localVoices.value.find((v) => v.isDraft) ?? null)
const importedVoices = computed(() => localVoices.value.filter((v) => !v.isDraft))

function formatMissing(missing: number[]): string {
  const shown = missing.slice(0, 10).join(', ')
  return missing.length > 10 ? `${shown} y ${missing.length - 10} más` : shown
}

async function onFilePicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  importError.value = ''
  try {
    await importZip(file, importName.value.trim() || 'Voz importada')
    importName.value = ''
  } catch (e) {
    importError.value =
      e instanceof IncompleteVoiceZipError
        ? `Al ZIP le faltan los números: ${formatMissing(e.missing)}`
        : 'No se pudo leer el ZIP. ¿Seguro que es un archivo de voz del bingo?'
  }
}

async function onRenameDraft(event: Event) {
  const value = (event.target as HTMLInputElement).value.trim()
  if (value) await renameVoice(DRAFT_VOICE_ID, value)
}
```

En el `<template>`, justo antes del bloque `<!-- Progress grid -->`:

```html
<p
  v-if="storageError"
  class="mb-3 rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-center text-xs text-red-300"
>
  {{ storageError }}
</p>
```

Y después del bloque del botón de exportar:

```html
<!-- Nombre del borrador -->
<div v-if="draftVoice" class="mt-4 flex flex-col items-center gap-1">
  <label class="text-xs font-semibold text-slate-500">Nombre de tu voz</label>
  <input
    class="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-center text-sm text-slate-200 outline-none focus:border-slate-500"
    :value="draftVoice.name"
    placeholder="Mi voz"
    @blur="onRenameDraft"
  />
</div>

<p class="mt-3 text-center text-xs text-slate-600">
  Guarda el ZIP para respaldar tu voz o importarla en otro dispositivo.
</p>

<!-- Importar -->
<div class="mt-6 border-t border-slate-800 pt-5">
  <div class="flex flex-col items-center gap-2">
    <button
      class="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-300 transition-all hover:border-slate-600 hover:text-white"
      @click="fileInput?.click()"
    >
      Importar ZIP
    </button>
    <input ref="fileInput" type="file" accept=".zip" class="hidden" @change="onFilePicked" />
    <p v-if="importError" class="max-w-md text-center text-xs text-red-400">{{ importError }}</p>
  </div>

  <div v-if="importedVoices.length" class="mt-5">
    <h2 class="mb-2 text-center text-xs font-bold tracking-wide text-slate-500 uppercase">Mis voces</h2>
    <ul class="mx-auto flex max-w-sm flex-col gap-1.5">
      <li
        v-for="voice in importedVoices"
        :key="voice.id"
        class="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2"
      >
        <span class="text-sm font-semibold text-slate-300">{{ voice.name }}</span>
        <span class="flex items-center gap-3">
          <span class="text-xs text-slate-600">{{ voice.count }}/75</span>
          <button
            class="cursor-pointer text-xs font-semibold text-red-400 transition-colors hover:text-red-300"
            @click="removeVoice(voice.id)"
          >
            Eliminar
          </button>
        </span>
      </li>
    </ul>
  </div>
</div>
```

Acordate de agregar `computed` al import de `vue` si no está.

- [ ] **Step 4: Correr los tests para verificar que pasan**

Run: `npx vitest run src/views/__tests__/RecordView.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5: Verificar la suite completa y los tipos**

Run: `npm test && npm run type-check`
Expected: todo verde.

- [ ] **Step 6: Commit**

```bash
git add src/views/RecordView.vue src/views/__tests__/RecordView.test.ts
git commit -m "feat(grabar): permitir importar y administrar voces desde zip"
```

---

### Task 7: Agrupar el selector de voces en el tablero

**Files:**
- Modify: `src/views/BoardView.vue:225-232` (el `<select>` de voces)
- Test: `src/views/__tests__/BoardView.test.ts` (agregar casos al archivo existente)

**Interfaces:**
- Consumes: `speakers` de `useBingoAudio()` (Task 5), ya con el campo `kind`.
- Produces: nada.

- [ ] **Step 1: Escribir el test que falla**

Agregar al final del `describe('BoardView')` existente en `src/views/__tests__/BoardView.test.ts`, reutilizando el helper `mountBoardView()` que ya está definido arriba en ese archivo. Sumar `flushPromises` al import de `@vue/test-utils` y estos imports al encabezado:

```ts
import { flushPromises } from '@vue/test-utils'
import { useVoiceLibrary } from '@/composables/useVoiceLibrary'
import { useBingoAudio } from '@/composables/useBingoAudio'
import { buildVoiceZip, TOTAL_NUMBERS } from '@/composables/voiceZip'
```

El test:

```ts
it('agrupa las voces propias aparte de las de la app', async () => {
  const clips = new Map<number, Blob>()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) {
    clips.set(n, new Blob([`n${n}`], { type: 'audio/webm;codecs=opus' }))
  }
  await useVoiceLibrary().importZip(await buildVoiceZip(clips), 'Tía Marta')

  // El selector solo se renderiza con el sonido encendido.
  const { soundEnabled } = useBingoAudio()
  soundEnabled.value = true

  const wrapper = mountBoardView()
  await flushPromises()

  const groups = wrapper.findAll('optgroup')
  expect(groups.map((g) => g.attributes('label'))).toEqual(['Voces de la app', 'Mis voces'])

  soundEnabled.value = false
  useVoiceLibrary().resetForTests()
})
```

`soundEnabled` es un `ref` exportado por el composable, así que se puede escribir directo. Se apaga al final para no filtrar estado a los tests siguientes del archivo.

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `npx vitest run src/views/__tests__/BoardView.test.ts`
Expected: FAIL — no hay `optgroup` en el markup.

- [ ] **Step 3: Reemplazar el `<select>` en `BoardView.vue`**

```html
<select
  class="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-slate-400 transition-all hover:border-slate-600"
  :value="selectedSpeakerId"
  @change="setSpeaker(($event.target as HTMLSelectElement).value)"
>
  <optgroup label="Voces de la app">
    <option v-for="s in speakers.filter((v) => v.kind === 'remote')" :key="s.id" :value="s.id">
      {{ s.name }}
    </option>
  </optgroup>
  <optgroup v-if="speakers.some((v) => v.kind === 'local')" label="Mis voces">
    <option v-for="s in speakers.filter((v) => v.kind === 'local')" :key="s.id" :value="s.id">
      {{ s.name }}
    </option>
  </optgroup>
</select>
```

Si el `optgroup` de "Voces de la app" queda solo cuando no hay voces locales, igual se muestra: es coherente con el resto y no molesta.

- [ ] **Step 4: Correr los tests para verificar que pasan**

Run: `npx vitest run src/views/__tests__/BoardView.test.ts`
Expected: PASS.

- [ ] **Step 5: Verificación final completa**

Run: `npm test && npm run type-check && npm run build`
Expected: los tres verdes. El build es obligatorio acá: es lo que corre el CI.

- [ ] **Step 6: Commit**

```bash
git add src/views/BoardView.vue src/views/__tests__/BoardView.test.ts
git commit -m "feat(tablero): agrupar voces propias en el selector"
```
