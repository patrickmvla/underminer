import { AppError } from '@/lib/errors'

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const MIN_DIMENSION = 200
const MAX_DIMENSION = 4096

// Magic bytes for supported image formats
const MAGIC_BYTES: Record<string, number[]> = {
  jpeg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47],
  gif: [0x47, 0x49, 0x46, 0x38],
  webp: [0x52, 0x49, 0x46, 0x46], // RIFF header — WebP also has WEBP at bytes 8-11
}

function detectFormat(buffer: Buffer): string | null {
  for (const [format, bytes] of Object.entries(MAGIC_BYTES)) {
    if (bytes.every((byte, i) => buffer[i] === byte)) {
      // Additional check for WebP — bytes 8-11 must be WEBP
      if (format === 'webp') {
        const webpMarker = buffer.slice(8, 12).toString('ascii')
        if (webpMarker !== 'WEBP') return null
      }
      return format
    }
  }
  return null
}

export function validateFileSize(size: number): void {
  if (size > MAX_FILE_SIZE) {
    throw new AppError(
      `File must be under ${MAX_FILE_SIZE / 1024 / 1024}MB`,
      'FILE_TOO_LARGE',
      400,
    )
  }
}

export function validateMagicBytes(buffer: Buffer): string {
  const format = detectFormat(buffer)
  if (!format) {
    throw new AppError(
      'Unsupported file type. Upload a JPEG, PNG, GIF, or WebP image.',
      'INVALID_FILE_TYPE',
      400,
    )
  }
  return format
}

export function validateDimensions(width: number, height: number): void {
  if (width < MIN_DIMENSION || height < MIN_DIMENSION) {
    throw new AppError(
      `Image must be at least ${MIN_DIMENSION}x${MIN_DIMENSION}px`,
      'INVALID_FILE_TYPE',
      400,
    )
  }
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    throw new AppError(
      `Image must be at most ${MAX_DIMENSION}x${MAX_DIMENSION}px`,
      'INVALID_FILE_TYPE',
      400,
    )
  }
}
