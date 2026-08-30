import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createUnhead, headSymbol } from '@unhead/vue'
import BoardView from '../BoardView.vue'
import { useBingoState } from '@/composables/useBingoState'
import { useVoiceLibrary } from '@/composables/useVoiceLibrary'
import { useBingoAudio } from '@/composables/useBingoAudio'
import { closeDb } from '@/composables/voiceStorage'
import { buildVoiceZip, TOTAL_NUMBERS } from '@/composables/voiceZip'

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: BoardView }],
  })
}

function mountBoardView() {
  const router = createTestRouter()
  const head = createUnhead()
  return mount(BoardView, {
    global: {
      plugins: [router],
      provide: { [headSymbol]: head },
    },
  })
}

// Es el único test del archivo que escribe en IndexedDB. Se limpia en un
// afterEach (no al final del cuerpo del test) para que corra aunque un
// expect falle antes de llegar ahí: resetForTests() solo limpia los refs en
// memoria, no la base, así que sin este wipe() una voz importada en un test
// que falla reaparecería en cualquier refresh() posterior.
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

describe('BoardView', () => {
  beforeEach(() => {
    const { resetBoard } = useBingoState()
    resetBoard()
  })

  afterEach(async () => {
    const { soundEnabled } = useBingoAudio()
    soundEnabled.value = false
    await wipe()
  })

  it('renders 75 number buttons', () => {
    const wrapper = mountBoardView()
    // 5 column headers (B, I, N, G, O) + 75 number buttons = 80 buttons total
    // plus the "Sacar número" button, "Cancelar"/"Reiniciar", sound toggle, etc.
    const numberButtons = wrapper
      .findAll('button')
      .filter((btn) => {
        const text = btn.text().trim()
        return /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= 75
      })
    expect(numberButtons).toHaveLength(75)
  })

  it('renders BINGO column headers', () => {
    const wrapper = mountBoardView()
    const html = wrapper.html()
    for (const letter of ['B', 'I', 'N', 'G', 'O']) {
      expect(html).toContain(letter)
    }
  })

  it('toggles a number when clicked', async () => {
    const wrapper = mountBoardView()
    const { calledNumbers } = useBingoState()

    // Find button with number 42
    const btn42 = wrapper
      .findAll('button')
      .find((btn) => btn.text().trim() === '42')!
    expect(btn42).toBeDefined()

    await btn42.trigger('click')
    expect(calledNumbers.value.has(42)).toBe(true)

    // Click again to untoggle
    await btn42.trigger('click')
    expect(calledNumbers.value.has(42)).toBe(false)
  })

  it('shows called count as 0/75 initially', () => {
    const wrapper = mountBoardView()
    expect(wrapper.html()).toContain('0')
    expect(wrapper.html()).toContain('/75')
  })

  it('updates called count after toggling numbers', async () => {
    const wrapper = mountBoardView()
    const btn1 = wrapper
      .findAll('button')
      .find((btn) => btn.text().trim() === '1')!

    await btn1.trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.html()).toContain('1')
    expect(wrapper.html()).toContain('/75')
  })

  it('shows Reiniciar button', () => {
    const wrapper = mountBoardView()
    const resetBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().includes('Reiniciar'))
    expect(resetBtn).toBeDefined()
  })

  it('shows Sacar número button', () => {
    const wrapper = mountBoardView()
    const drawBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().includes('Sacar número'))
    expect(drawBtn).toBeDefined()
  })

  it('pide confirmación antes de reiniciar y borra al segundo toque', async () => {
    const wrapper = mountBoardView()
    const { calledNumbers } = useBingoState()

    const btn5 = wrapper
      .findAll('button')
      .find((btn) => btn.text().trim() === '5')!
    await btn5.trigger('click')
    expect(calledNumbers.value.size).toBe(1)

    const resetBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().includes('Reiniciar'))!

    // Primer toque: solo pide confirmación, el tablero queda intacto.
    await resetBtn.trigger('click')
    expect(calledNumbers.value.size).toBe(1)
    expect(wrapper.text()).toContain('¿Seguro?')

    // Segundo toque: ahora sí borra.
    const confirmBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().includes('¿Seguro?'))!
    await confirmBtn.trigger('click')
    expect(calledNumbers.value.size).toBe(0)
  })

  it('deshace el último número cantado sin tocar los anteriores', async () => {
    const wrapper = mountBoardView()
    const { calledNumbers, lastCalled } = useBingoState()

    for (const value of ['5', '20']) {
      await wrapper.findAll('button').find((btn) => btn.text().trim() === value)!.trigger('click')
    }
    expect(calledNumbers.value.size).toBe(2)
    expect(lastCalled.value).toBe(20)

    const undoBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().includes('Deshacer'))!
    await undoBtn.trigger('click')

    expect(calledNumbers.value.has(20)).toBe(false)
    expect(calledNumbers.value.has(5)).toBe(true)
    expect(lastCalled.value).toBe(5)
  })

  it('no ofrece deshacer cuando el tablero está vacío', () => {
    const wrapper = mountBoardView()
    expect(wrapper.findAll('button').some((btn) => btn.text().includes('Deshacer'))).toBe(false)
  })

  it('muestra el número actual en el modo proyección', async () => {
    const wrapper = mountBoardView()

    await wrapper.findAll('button').find((btn) => btn.text().trim() === '5')!.trigger('click')
    await wrapper.findAll('button').find((btn) => btn.text().includes('Proyectar'))!.trigger('click')

    // El overlay se teletransporta al body, fuera del árbol del wrapper.
    expect(document.body.textContent).toContain('B-5')
    expect(document.body.textContent).toContain('Salir (Esc)')
  })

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
  })
})
