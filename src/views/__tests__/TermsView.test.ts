import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createUnhead, headSymbol } from '@unhead/vue'
import TermsView from '../TermsView.vue'

function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/terminos', component: TermsView }],
  })
  return mount(TermsView, {
    global: { plugins: [router], provide: { [headSymbol]: createUnhead() } },
  })
}

describe('TermsView', () => {
  // Ojo: esta versión tiene que coincidir con `bingo.terms_version` del repo
  // bingo-api, que es la que la API guarda junto a cada envío como constancia
  // de bajo qué texto se aceptó. Viven en repos distintos, así que ningún test
  // puede verificar que estén sincronizadas: si cambias una, cambia la otra.
  it('declara la versión vigente de los términos', () => {
    expect(mountView().text()).toContain('Versión 2')
  })

  it('exige que la voz enviada sea propia y cubre el caso de menores de edad', () => {
    const texto = mountView().text()
    expect(texto).toContain('Solo puedes enviar tu propia voz')
    expect(texto).toContain('menor de 18 años')
  })

  it('aclara que la cesión no es exclusiva y la grabación sigue siendo de quien la donó', () => {
    const texto = mountView().text()
    expect(texto).toContain('La grabación sigue siendo tuya')
    expect(texto).toContain('no es exclusiva')
  })

  it('declara que se guarda la dirección IP y para qué', () => {
    const texto = mountView().text()
    expect(texto).toContain('dirección IP')
    expect(texto).toContain('constancia')
  })

  it('ofrece acceder, corregir o eliminar los datos, aparte de retirar la voz', () => {
    const texto = mountView().text()
    expect(texto).toContain('corregirlos o eliminarlos')
    expect(texto).toContain('independiente de retirar tu voz')
  })

  it('es honesto sobre lo que un retiro no puede deshacer', () => {
    const texto = mountView().text()
    expect(texto).toContain('caché')
    expect(texto).toContain('no lo controlamos')
  })

  it('indica la ley aplicable', () => {
    expect(mountView().text()).toContain('ley chilena')
  })

  it('mantiene visible la advertencia de que falta revisión legal', () => {
    expect(mountView().text()).toContain('todavía no lo ha revisado un')
  })

  it('explica la cesión de uso de la grabación', () => {
    const texto = mountView().text()
    expect(texto).toContain('gratuita')
    expect(texto).toContain('indefinida')
  })

  it('explica para qué se usa el correo', () => {
    expect(mountView().text()).toContain('correo')
  })

  it('aclara que lo que queda visible es el nombre de la voz, no el nombre propio de quien la donó', () => {
    const texto = mountView().text()
    expect(texto).toContain('nombre de tu voz')
    expect(texto).toContain('no tu nombre propio')
    expect(texto).not.toContain('Tu nombre queda visible')
  })
})
