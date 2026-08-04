import { describe, it, expect } from 'vitest'
import JSZip from 'jszip'
import { parseVoiceZip, buildVoiceZip, IncompleteVoiceZipError, TOTAL_NUMBERS } from '../voiceZip'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

function fullClips(): Map<number, Blob> {
  const clips = new Map<number, Blob>()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) clips.set(n, blobFor(`n${n}`))
  return clips
}

async function zipOf(names: string[]): Promise<Blob> {
  const zip = new JSZip()
  for (const name of names) zip.file(name, `contenido de ${name}`)
  const buffer = await zip.generateAsync({ type: 'arraybuffer' })
  return new Blob([buffer], { type: 'application/zip' })
}

function allNames(): string[] {
  return Array.from({ length: TOTAL_NUMBERS }, (_, i) => `${i + 1}.webm`)
}

describe('voiceZip', () => {
  it('exporta e importa el mismo contenido (ida y vuelta)', async () => {
    const zip = await buildVoiceZip(fullClips())
    const parsed = await parseVoiceZip(zip)

    expect(parsed.size).toBe(TOTAL_NUMBERS)
    expect(await parsed.get(1)!.text()).toBe('n1')
    expect(await parsed.get(75)!.text()).toBe('n75')
  })

  it('exporta los archivos con el nombre N.webm sin ceros a la izquierda', async () => {
    const zip = await buildVoiceZip(fullClips())
    const buffer = await zip.arrayBuffer()
    const names = Object.keys(await JSZip.loadAsync(buffer).then((z) => z.files))
    expect(names).toContain('1.webm')
    expect(names).toContain('75.webm')
    expect(names).not.toContain('01.webm')
  })

  it('informa el progreso de 0 a 100 al exportar', async () => {
    const seen: number[] = []
    await buildVoiceZip(fullClips(), (p) => seen.push(p))
    expect(seen.length).toBeGreaterThan(0)
    expect(Math.max(...seen)).toBe(100)
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0)
  })

  it('lanza IncompleteVoiceZipError listando los números faltantes', async () => {
    const names = allNames().filter((n) => n !== '3.webm' && n !== '47.webm')
    const zip = await zipOf(names)

    await expect(parseVoiceZip(zip)).rejects.toThrow(IncompleteVoiceZipError)
    await expect(parseVoiceZip(zip)).rejects.toMatchObject({ missing: [3, 47] })
  })

  it('acepta un zip que trae los archivos dentro de una carpeta', async () => {
    const zip = await zipOf(allNames().map((n) => `mi-voz/${n}`))
    const parsed = await parseVoiceZip(zip)
    expect(parsed.size).toBe(TOTAL_NUMBERS)
  })

  it('ignora archivos que no son N.webm', async () => {
    const zip = await zipOf([...allNames(), 'README.txt', 'notas.md'])
    const parsed = await parseVoiceZip(zip)
    expect(parsed.size).toBe(TOTAL_NUMBERS)
  })

  it('ignora números fuera del rango 1-75', async () => {
    const zip = await zipOf([...allNames(), '0.webm', '76.webm'])
    const parsed = await parseVoiceZip(zip)
    expect(parsed.size).toBe(TOTAL_NUMBERS)
    expect(parsed.has(76)).toBe(false)
  })

  it('un zip vacío reporta los 75 números como faltantes', async () => {
    const zip = await zipOf([])
    await expect(parseVoiceZip(zip)).rejects.toMatchObject({ missing: expect.arrayContaining([1, 75]) })
  })

  it('los clips importados tienen tipo MIME audio/webm;codecs=opus para compatibilidad con Safari', async () => {
    const zip = await buildVoiceZip(fullClips())
    const parsed = await parseVoiceZip(zip)
    expect(parsed.get(1)!.type).toBe('audio/webm;codecs=opus')
    expect(parsed.get(50)!.type).toBe('audio/webm;codecs=opus')
    expect(parsed.get(75)!.type).toBe('audio/webm;codecs=opus')
  })
})
