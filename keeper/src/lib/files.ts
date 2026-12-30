import { AppError } from './errors.ts'

export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
export const IMAGE_TYPES = FILE_TYPES.slice(1)
export const MAX_BYTES = 20 * 1024 * 1024
const MAX_SCAN_PDF = 9 * 1024 * 1024
const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export const extensionFor = (mime: string) => EXTENSION[mime] ?? 'bin'
export const baseName = (file: string) => file.replace(/\.[^.]+$/, '')

export function checkFile(file: File, types = FILE_TYPES): string | null {
  if (!types.includes(file.type))
    return types === IMAGE_TYPES ? 'Choose a JPEG, PNG or WebP image.' : 'Choose a PDF, JPEG, PNG or WebP file.'
  if (file.size > MAX_BYTES) return 'This file is larger than 20 MB.'
  if (file.size === 0) return 'This file is empty.'
  return null
}

export const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

async function shrink(file: File, maxSide: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new AppError('KEEPER couldn’t open this image.')
  })
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.86))
  if (!blob) throw new AppError('KEEPER couldn’t open this image.')
  return blob
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done((reader.result as string).split(',')[1])
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(blob)
  })

/** A smaller copy for reading. The original is what gets stored. */
export async function prepareScan(file: File): Promise<{ media_type: string; data: string }> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_SCAN_PDF) throw new AppError('This PDF is too large to read automatically.')
    return { media_type: file.type, data: await toBase64(file) }
  }
  return { media_type: 'image/jpeg', data: await toBase64(await shrink(file, 2200)) }
}

export async function prepareProductImage(file: File): Promise<File> {
  return new File([await shrink(file, 1400)], `${baseName(file.name)}.jpg`, { type: 'image/jpeg' })
}
