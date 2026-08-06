import { ref, computed, watch } from 'vue'
import { useVoiceLibrary } from './useVoiceLibrary'
import { apiUrl } from './apiConfig'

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

interface ApiVoicePack {
  id: number
  slug: string
  name: string
  base_url: string
}

// Voces publicadas por otras personas y aprobadas por la API. Viven en un ref
// de módulo aparte de las cinco fijas: así un fallo de red al pedirlas no
// arriesga tocar remoteSpeakers, que tiene que seguir andando sin conexión.
const apiSpeakers = ref<Speaker[]>([])

const speakers = computed<Speaker[]>(() => [
  ...remoteSpeakers,
  ...apiSpeakers.value,
  ...library.localVoices.value
    .filter((v) => v.complete)
    .map((v) => ({ id: v.id, name: v.name, kind: 'local' as const })),
])

async function fetchRemoteVoices(): Promise<void> {
  try {
    const response = await fetch(`${apiUrl()}/api/voice-packs`)
    if (!response.ok) {
      apiSpeakers.value = []
      return
    }
    const body = (await response.json()) as { data: ApiVoicePack[] }
    const fixedIds = new Set(remoteSpeakers.map((s) => s.id))
    // Además de nunca pisar una de las cinco voces fijas, un pack mal creado
    // en la API podría repetir un slug: sin este segundo filtro, dos entradas
    // con el mismo id llegarían al selector de BoardView (`:key="s.id"`) y
    // Vue avisaría de keys duplicadas mostrando la voz dos veces. Se conserva
    // la primera aparición de cada slug.
    const seenSlugs = new Set<string>()
    apiSpeakers.value = (body.data ?? [])
      .filter((pack) => {
        if (fixedIds.has(pack.slug) || seenSlugs.has(pack.slug)) return false
        seenSlugs.add(pack.slug)
        return true
      })
      .map((pack) => ({
        id: pack.slug,
        name: pack.name,
        kind: 'remote' as const,
        baseUrl: pack.base_url,
      }))
  } catch {
    // Sin red, o la API no responde: el juego sigue sonando con las cinco
    // voces fijas y las locales, sin lanzar ni romper nada.
    apiSpeakers.value = []
  }
}

const soundEnabled = ref<boolean>(localStorage.getItem(SOUND_KEY) === 'true')
// Una voz guardada que ya no existe dejaría el selector en blanco, así que se descarta.
// Se valida solo contra remoteSpeakers al arrancar: las locales todavía no cargaron
// desde IndexedDB en este punto.
const storedSpeakerId = localStorage.getItem(SPEAKER_KEY)
const selectedSpeakerId = ref<string>(
  storedSpeakerId && storedSpeakerId.length > 0 ? storedSpeakerId : remoteSpeakers[0]!.id,
)
const preloadProgress = ref(0)
const isPreloading = ref(false)

const audioCache = new Map<string, HTMLAudioElement>()

watch(soundEnabled, (v) => localStorage.setItem(SOUND_KEY, String(v)))
watch(selectedSpeakerId, (v) => localStorage.setItem(SPEAKER_KEY, v))

// `library.refresh()` (IndexedDB) resuelve en milisegundos; `fetchRemoteVoices()`
// (red) puede tardar segundos o directamente fallar. Si el watch de abajo
// reaccionara al primer cambio de `speakers` -el que dispara el refresh
// local, casi inmediato- vería la lista con las voces de la API todavía sin
// llegar: un id guardado en localStorage que corresponde a una voz publicada
// no aparecería todavía, y el watch la reasignaría a Cristian. Como el watch
// de persistencia de arriba graba cualquier cambio de `selectedSpeakerId`,
// esa reasignación quedaría guardada para siempre, aunque la voz de la API
// llegara un instante después. `sourcesReady` bloquea la reasignación hasta
// que ambas fuentes hayan terminado de resolver (con éxito o no).
const sourcesReady = ref(false)

// Si la voz local seleccionada desaparece de la lista (se borra, o se
// regraba y queda incompleta), no hay que seguir cayendo en silencio a
// Cristian: se reasigna explícitamente a la primera voz remota. Este watch
// solo dispara ante cambios reales de `speakers` (nunca al arrancar el
// módulo, porque `watch` sin `immediate` no corre en el montaje), así que
// para cuando corre por primera vez las voces locales ya cargaron desde
// IndexedDB y un id local recién restaurado de localStorage no se descarta
// por error.
watch(speakers, (list) => {
  if (!sourcesReady.value) return
  if (!list.some((s) => s.id === selectedSpeakerId.value)) {
    selectedSpeakerId.value = remoteSpeakers[0]!.id
  }
})

async function loadAudio(speakerId: string, num: number): Promise<HTMLAudioElement | null> {
  const speaker = speakers.value.find((s) => s.id === speakerId)
  // Sin esto, un id que ya no existe (voz local borrada) caía de vuelta a la
  // primera voz remota y sonaba otra persona sin avisar. Mejor no sonar nada.
  if (!speaker) return null

  const key = `${speakerId}:${num}`
  // El audioCache solo tiene sentido para las voces remotas, que pagan
  // latencia de red real. Cachear el HTMLAudioElement de una voz local es lo
  // que hacía que, al regrabar un clip en /grabar, el juego siguiera sonando
  // la toma vieja para siempre: el clip nuevo ya está en disco y su URL la
  // resuelve `getClipUrl` al instante, así que no hay nada que cachear acá.
  if (speaker.kind === 'remote') {
    const cached = audioCache.get(key)
    if (cached) return cached
  }

  const src = speaker.kind === 'local' ? await library.getClipUrl(speakerId, num) : `${speaker.baseUrl!}/${num}.webm`
  if (!src) return null

  return new Promise((resolve) => {
    const audio = new Audio(src)
    audio.preload = 'auto'
    audio.addEventListener('canplaythrough', () => {
      if (speaker.kind === 'remote') audioCache.set(key, audio)
      resolve(audio)
    }, { once: true })
    audio.addEventListener('error', () => {
      // Still cache to avoid retrying broken URLs (solo para remotas)
      if (speaker.kind === 'remote') audioCache.set(key, audio)
      resolve(audio)
    }, { once: true })
    audio.load()
  })
}

async function preloadAll() {
  if (isPreloading.value) return
  const id = selectedSpeakerId.value
  if (speakers.value.find((s) => s.id === id)?.kind === 'local') {
    // Ya están en disco: no hay nada que descargar.
    preloadProgress.value = 75
    return
  }

  isPreloading.value = true
  preloadProgress.value = 0

  const batch = 10
  for (let start = 1; start <= 75; start += batch) {
    const end = Math.min(start + batch - 1, 75)
    const promises: Promise<HTMLAudioElement | null>[] = []
    for (let n = start; n <= end; n++) promises.push(loadAudio(id, n))
    await Promise.all(promises)
    preloadProgress.value = end
    // Bail if speaker changed mid-preload
    if (selectedSpeakerId.value !== id) break
  }

  isPreloading.value = false
}

function toggleSound() {
  soundEnabled.value = !soundEnabled.value
  if (soundEnabled.value) preloadAll()
}

function setSpeaker(id: string) {
  if (!speakers.value.some((s) => s.id === id)) return
  selectedSpeakerId.value = id
  if (soundEnabled.value) preloadAll()
}

async function playNumber(num: number) {
  if (!soundEnabled.value) return
  const audio = await loadAudio(selectedSpeakerId.value, num)
  if (!audio) return
  audio.currentTime = 0
  audio.play().catch(() => {})
}

// Junta las dos fuentes que alimentan `speakers` (la librería local y la
// API) y solo entonces levanta `sourcesReady`, para que el watch de arriba
// pueda confiar en que la lista ya está completa antes de decidir si
// reasignar la voz seleccionada.
async function initSources(): Promise<void> {
  const tasks: Promise<unknown>[] = [library.refresh()]
  // Sin VITE_API_URL no hay backend al que pedirle nada (ver apiConfig.ts):
  // ni vale la pena esperar por una petición que ni se va a hacer, ni tiene
  // sentido dispararla contra un host que no existe.
  if (apiUrl()) tasks.push(fetchRemoteVoices())
  await Promise.allSettled(tasks)
  sourcesReady.value = true
}

// Auto-preload on first use if enabled
if (soundEnabled.value) preloadAll()
void initSources()

export function useBingoAudio() {
  return {
    soundEnabled,
    selectedSpeakerId,
    speakers,
    preloadProgress,
    isPreloading,
    toggleSound,
    setSpeaker,
    playNumber,
    fetchRemoteVoices,
  }
}
