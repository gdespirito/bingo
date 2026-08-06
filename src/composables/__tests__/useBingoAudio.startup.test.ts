import { ref } from 'vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { closeDb } from '../voiceStorage'

// Este archivo importa `useBingoAudio` de forma dinámica y recién dentro de
// cada test (nunca en el tope del archivo): así se controla exactamente qué
// variables de entorno y qué mock de `fetch` ve el módulo la primera vez que
// se evalúa, que es cuando dispara sus efectos de arranque
// (`library.refresh()` / `fetchRemoteVoices()` / la persistencia de la voz
// seleccionada). Con un `import` estático normal esas decisiones ya habrían
// pasado antes de que el test alcance a preparar el escenario.

async function wipeDb() {
  closeDb()
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('bingo-voices')
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

async function tick(times = 20) {
  for (let i = 0; i < times; i++) await Promise.resolve()
}

describe('useBingoAudio - arranque del módulo', () => {
  beforeEach(async () => {
    vi.resetModules()
    await wipeDb()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.doUnmock('../useVoiceLibrary')
  })

  it('no llama a la api al importar el módulo si VITE_API_URL no está definida', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    await import('../useBingoAudio')
    // fake-indexeddb despacha cada paso en una macrotarea nueva; unas
    // cuantas vueltas de más no cuestan nada y evitan un falso verde por
    // haber revisado demasiado temprano.
    for (let i = 0; i < 40; i++) await new Promise((resolve) => setTimeout(resolve, 0))

    // Este es el estado real de hoy (backend no desplegado) y también el
    // default en los tests, que tampoco definen la variable: sin esto, la
    // suite completa saldría a la red de verdad y fallaría por DNS.
    expect(import.meta.env.VITE_API_URL).toBeUndefined()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('conserva la voz de la api elegida antes de una recarga, aunque el fetch tarde más que indexeddb', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    // Simula una recarga: la persona ya había elegido esta voz en una
    // sesión anterior y quedó guardada.
    localStorage.setItem('bingo-speaker', 'tia-marta')

    // Se reemplaza useVoiceLibrary por una versión controlada en vez de
    // confiar en la duración real de fake-indexeddb: lo único que importa
    // para este test es que la fuente local termine ANTES que la de la
    // api, no cuántas macrotareas tarda IndexedDB de verdad (que varía
    // según qué otros tests corrieron antes en el mismo proceso).
    const localVoices = ref<{ id: string; name: string; count: number; complete: boolean; isDraft: boolean }[]>([])
    vi.doMock('../useVoiceLibrary', () => ({
      useVoiceLibrary: () => ({
        localVoices,
        refresh: vi.fn(async () => {
          // Reasigna a una referencia nueva, igual que el refresh real:
          // eso es lo que dispara el recómputo de `speakers`.
          localVoices.value = []
        }),
        getClipUrl: vi.fn(async () => null),
      }),
    }))

    let resolveFetch!: (value: Response) => void
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve
    })
    vi.stubGlobal('fetch', vi.fn(() => pending))

    const { useBingoAudio } = await import('../useBingoAudio')
    const { selectedSpeakerId, speakers } = useBingoAudio()

    // El refresh local (mockeado, resuelve casi al instante) ya tuvo tiempo
    // de sobra; la petición a la api sigue pendiente a propósito. Sin el
    // fix, acá ya se habría reasignado a Cristian.
    await tick()
    expect(selectedSpeakerId.value).toBe('tia-marta')

    resolveFetch(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 1,
              slug: 'tia-marta',
              name: 'Tía Marta',
              base_url: 'https://storage.freshwork.dev/bingo/tia-marta',
            },
          ],
        }),
        { status: 200 },
      ),
    )
    await tick()

    expect(selectedSpeakerId.value).toBe('tia-marta')
    expect(speakers.value.some((s) => s.id === 'tia-marta')).toBe(true)
  })
})
