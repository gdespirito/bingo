/**
 * Constantes globales del sitio. Se consumen tanto desde la app (Vue) como
 * desde el plugin de build que prerenderiza el HTML de cada ruta, así que
 * este archivo no debe importar nada de Vue ni del DOM.
 */

export const SITE_URL = 'https://bingoo.app'
export const SITE_NAME = 'Bingoo'
export const SITE_LOCALE = 'es_CL'
export const SITE_LANG = 'es'
export const THEME_COLOR = '#0f172a'

/** Imagen de compartir por defecto (1200x630, el ratio que esperan OG y Twitter). */
export const DEFAULT_OG_IMAGE = '/og/bingoo-og.png'
export const OG_IMAGE_WIDTH = 1200
export const OG_IMAGE_HEIGHT = 630

export function absoluteUrl(path: string): string {
  if (path.startsWith('http')) return path
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`
}
