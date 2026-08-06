// Único lugar donde vive la URL base de la API de voces. useBingoAudio (lee
// los packs publicados) y useVoiceSubmission (envía uno nuevo) importan esto
// en vez de repetir el default: si cambia, cambia para los dos a la vez.
export const API_URL = import.meta.env.VITE_API_URL ?? 'https://api.bingoo.app'
