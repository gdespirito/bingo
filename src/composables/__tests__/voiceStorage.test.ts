import { describe, it, expect, beforeEach, vi } from 'vitest'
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

  describe('abort de la transacción', () => {
    // En Chrome, cuando la cuota se agota al comprometer una transacción de
    // escritura con blobs grandes, la request individual ya disparó
    // 'success' (su resultado quedó en req.result) y la transacción aborta
    // recién después, al hacer commit. Se reproduce acá enganchando un
    // segundo listener de 'success' sobre IDBObjectStore.prototype.put que
    // aborta la transacción apenas la request "tiene éxito" — el mismo
    // patrón temporal, aunque la causa real (cuota) no se pueda simular con
    // fake-indexeddb.
    it('putClip no resuelve con éxito si la transacción aborta después de que la request ya tuvo éxito', async () => {
      const originalPut = IDBObjectStore.prototype.put
      const spy = vi
        .spyOn(IDBObjectStore.prototype, 'put')
        .mockImplementationOnce(function (this: IDBObjectStore, ...args: Parameters<typeof originalPut>) {
          const req = originalPut.apply(this, args)
          req.addEventListener('success', () => req.transaction!.abort())
          return req
        })

      // transaction.abort() explícito no setea transaction.error (queda
      // null), a diferencia de un abort real por cuota agotada. Lo que
      // importa acá es que la promesa rechace en vez de resolver.
      try {
        await expect(putClip(DRAFT_VOICE_ID, 9, blobFor('nueve'))).rejects.toBeDefined()
      } finally {
        spy.mockRestore()
      }

      // El clip no quedó guardado: si hubiera resuelto en éxito (bug viejo),
      // el número 9 aparecería marcado como grabado sin estarlo de verdad.
      expect(await getClip(DRAFT_VOICE_ID, 9)).toBeNull()
    })

    it('una lectura no resuelve con éxito si la transacción aborta después de que la request ya tuvo éxito', async () => {
      await putClip(DRAFT_VOICE_ID, 9, blobFor('nueve'))

      const originalGet = IDBObjectStore.prototype.get
      const spy = vi
        .spyOn(IDBObjectStore.prototype, 'get')
        .mockImplementationOnce(function (this: IDBObjectStore, ...args: Parameters<typeof originalGet>) {
          const req = originalGet.apply(this, args)
          req.addEventListener('success', () => req.transaction!.abort())
          return req
        })

      try {
        await expect(getClip(DRAFT_VOICE_ID, 9)).rejects.toBeDefined()
      } finally {
        spy.mockRestore()
      }
    })
  })

  describe('openDb', () => {
    it('no cachea la promesa si el open falla: un fallo transitorio no deja indexeddb muerto para el resto de la sesión', async () => {
      const realOpen = indexedDB.open.bind(indexedDB)
      const openSpy = vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
        const fakeReq = {
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null as (() => void) | null,
          error: new DOMException('boom', 'UnknownError'),
        } as unknown as IDBOpenDBRequest
        queueMicrotask(() => fakeReq.onerror?.(new Event('error') as never))
        return fakeReq
      })

      try {
        await expect(putClip(DRAFT_VOICE_ID, 1, blobFor('uno'))).rejects.toBeTruthy()

        // Si openDb() hubiera cacheado la promesa rechazada, este segundo
        // intento (que sí abre la base real) también fallaría para siempre.
        openSpy.mockImplementation((...args) => realOpen(...args))
        await putClip(DRAFT_VOICE_ID, 1, blobFor('uno'))
        expect(await getClip(DRAFT_VOICE_ID, 1)).not.toBeNull()
      } finally {
        openSpy.mockRestore()
      }
    })
  })
})
