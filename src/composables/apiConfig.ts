// Único lugar donde vive la URL base de la API de voces. useBingoAudio (lee
// los packs publicados) y useVoiceSubmission (envía uno nuevo) llaman a
// apiUrl() en vez de repetir el default: si cambia, cambia para los dos a la
// vez.
//
// El backend todavía no está desplegado (agosto 2026): api.bingoo.app no
// resuelve y no va a resolver por un tiempo. El Dockerfile no pasa
// VITE_API_URL como build arg, así que hoy el build de producción -y los
// tests, que tampoco la definen- ven la variable vacía. Con la variable
// vacía se considera que no hay backend: nadie debe pedir la lista de packs
// publicados ni mostrar el formulario para enviar una voz nueva, porque
// ambas cosas fallarían (DNS que no resuelve, o un ZIP armado entero para
// terminar en "revisa tu conexión", culpando al usuario de un backend
// ausente). Cuando el backend esté arriba, el pipeline de deploy define
// VITE_API_URL como build arg y todo lo que depende de esto vuelve a
// aparecer solo, sin tocar código.
//
// Se expone como función y no como constante calculada una sola vez al
// importar el módulo: así cada consumidor lee el valor vigente en el
// momento en que lo necesita. Vite igual la reemplaza en build time en cada
// punto donde aparece `import.meta.env.VITE_API_URL` (no solo al tope de
// este archivo), así que en producción sigue siendo tan estático como una
// constante; en los tests, en cambio, esto permite togglear la variable con
// `vi.stubEnv` sin tener que reimportar media aplicación.
export function apiUrl(): string {
  return import.meta.env.VITE_API_URL ?? ''
}
