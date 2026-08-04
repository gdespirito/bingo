export const TOTAL_NUMBERS = 75

export class IncompleteVoiceZipError extends Error {
  readonly missing: number[]

  constructor(missing: number[]) {
    super(`Al ZIP le faltan ${missing.length} números`)
    this.name = 'IncompleteVoiceZipError'
    this.missing = missing
  }
}

// Se acepta que los archivos vengan dentro de una carpeta: mucha gente comprime
// el directorio en vez de su contenido.
function numberFromEntry(path: string): number | null {
  const base = path.split('/').pop() ?? ''
  const match = /^(\d+)\.webm$/i.exec(base)
  if (!match) return null
  const n = Number(match[1])
  return n >= 1 && n <= TOTAL_NUMBERS ? n : null
}

export async function parseVoiceZip(file: Blob): Promise<Map<number, Blob>> {
  const JSZip = (await import('jszip')).default
  // Convert to ArrayBuffer before passing to jszip: happy-dom's FileReader does not
  // recognize the node:buffer Blob that setup.ts injects, so we convert here to avoid
  // "Failed to execute 'readAsArrayBuffer' on 'FileReader'" errors in the test environment.
  const buffer = await file.arrayBuffer()
  const zip = await JSZip.loadAsync(buffer)

  const clips = new Map<number, Blob>()
  const entries = Object.values(zip.files).filter((e) => !e.dir)
  for (const entry of entries) {
    const n = numberFromEntry(entry.name)
    if (n === null) continue
    // Re-wrap with correct MIME type: jszip's entry.async('blob') creates a Blob with
    // type: '', but Safari is strict with object URLs lacking a type, so we restore
    // the correct audio/webm;codecs=opus type to ensure playback on iOS.
    const rawBlob = await entry.async('blob')
    const typedBlob = new Blob([rawBlob], { type: 'audio/webm;codecs=opus' })
    clips.set(n, typedBlob)
  }

  const missing: number[] = []
  for (let n = 1; n <= TOTAL_NUMBERS; n++) {
    if (!clips.has(n)) missing.push(n)
  }
  if (missing.length > 0) throw new IncompleteVoiceZipError(missing)

  return clips
}

export async function buildVoiceZip(
  clips: Map<number, Blob>,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()

  const entries = Array.from(clips.entries()).sort((a, b) => a[0] - b[0])
  for (let i = 0; i < entries.length; i++) {
    const [num, blob] = entries[i]!
    // Convert to ArrayBuffer before passing to jszip to avoid FileReader compatibility
    // issues in the test environment (see comment in parseVoiceZip).
    const buffer = await blob.arrayBuffer()
    zip.file(`${num}.webm`, buffer)
    onProgress?.(Math.round(((i + 1) / entries.length) * 80))
  }

  const buffer = await zip.generateAsync({ type: 'arraybuffer' }, (meta) => {
    onProgress?.(80 + Math.round((meta.percent / 100) * 20))
  })
  onProgress?.(100)
  return new Blob([buffer], { type: 'application/zip' })
}
