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
  it('declara la versión vigente de los términos', () => {
    expect(mountView().text()).toContain('Versión 1')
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
