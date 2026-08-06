import { describe, it, expect, afterEach, vi } from 'vitest'
import { apiUrl } from '../apiConfig'

describe('apiConfig', () => {
  afterEach(() => vi.unstubAllEnvs())

  // El backend todavía no está desplegado y el Dockerfile no pasa
  // VITE_API_URL como build arg, así que este es el estado real de
  // producción hoy. También es, por construcción, el estado por defecto en
  // los tests (nadie la define acá tampoco): si esto alguna vez dejara de
  // ser cierto, toda la suite empezaría a salir a la red de verdad al
  // importar useBingoAudio (ver useBingoAudio.startup.test.ts).
  it('sin VITE_API_URL definida, devuelve un string vacío', () => {
    expect(import.meta.env.VITE_API_URL).toBeUndefined()
    expect(apiUrl()).toBe('')
  })

  it('con VITE_API_URL definida, la usa', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.bingoo.app')
    expect(apiUrl()).toBe('https://api.bingoo.app')
  })
})
