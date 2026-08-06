import { ref } from 'vue'
import { useVoiceLibrary } from './useVoiceLibrary'
import { TOTAL_NUMBERS } from './voiceZip'

export type SubmissionStatus = 'idle' | 'sending' | 'sent' | 'error'

const API_URL = import.meta.env.VITE_API_URL ?? 'https://api.bingoo.app'

const status = ref<SubmissionStatus>('idle')
const errorMessage = ref('')

interface ValidationErrorBody {
  message?: string
  errors?: Record<string, string[]>
}

function firstValidationError(body: ValidationErrorBody): string {
  const errors = body.errors ?? {}
  const zipErrors = errors.zip
  if (zipErrors && zipErrors.length > 0) return zipErrors[0]!
  for (const key of Object.keys(errors)) {
    const messages = errors[key]
    if (messages && messages.length > 0) return messages[0]!
  }
  return body.message ?? 'Datos inválidos.'
}

async function submit(name: string, email: string, voiceId: string): Promise<void> {
  const library = useVoiceLibrary()
  const voice = library.localVoices.value.find((v) => v.id === voiceId)
  if (!voice || voice.count < TOTAL_NUMBERS) {
    status.value = 'error'
    errorMessage.value = 'No puedes enviar una voz incompleta. Te faltan números por grabar.'
    return
  }

  status.value = 'sending'
  errorMessage.value = ''

  try {
    const zip = await library.exportVoiceZip(voiceId)

    const form = new FormData()
    form.set('name', name)
    form.set('email', email)
    form.set('terms_accepted', '1')
    form.set('zip', zip, 'voz.zip')

    const response = await fetch(`${API_URL}/api/voice-packs`, {
      method: 'POST',
      body: form,
    })

    if (response.status === 201) {
      status.value = 'sent'
      return
    }

    if (response.status === 422) {
      const body = (await response.json()) as ValidationErrorBody
      status.value = 'error'
      errorMessage.value = firstValidationError(body)
      return
    }

    if (response.status === 429) {
      status.value = 'error'
      errorMessage.value = 'Enviaste varias voces seguidas. Espera un rato antes de intentar de nuevo.'
      return
    }

    status.value = 'error'
    errorMessage.value = 'No pudimos enviar tu voz. Intenta de nuevo en un rato.'
  } catch {
    status.value = 'error'
    errorMessage.value = 'No pudimos enviar tu voz: revisa tu conexión. Tu grabación sigue guardada acá.'
  }
}

function reset(): void {
  status.value = 'idle'
  errorMessage.value = ''
}

export function useVoiceSubmission() {
  return {
    status,
    errorMessage,
    submit,
    reset,
  }
}
