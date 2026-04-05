import sharp from 'sharp'
import { encode } from 'blurhash'

const MAX_WIDTH = 1920
const THUMB_WIDTH = 400
const WEBP_QUALITY = 85
const THUMB_QUALITY = 70

export interface ProcessedImage {
  main: Buffer
  thumbnail: Buffer
  blurhash: string
  width: number
  height: number
}

export async function processImage(input: Buffer): Promise<ProcessedImage> {
  // Get original dimensions
  const metadata = await sharp(input).metadata()
  if (!metadata.width || !metadata.height) {
    throw new Error('Could not read image dimensions')
  }

  // Resize main image — EXIF stripped by default in Sharp
  const { data: mainData, info: mainInfo } = await sharp(input)
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer({ resolveWithObject: true })

  // Generate thumbnail
  const thumbnail = await sharp(input)
    .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
    .webp({ quality: THUMB_QUALITY })
    .toBuffer()

  // Generate blurhash from small version
  const { data: rawPixels, info: rawInfo } = await sharp(input)
    .resize(32, 32, { fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const blurhash = encode(
    new Uint8ClampedArray(rawPixels),
    rawInfo.width,
    rawInfo.height,
    4,
    3,
  )

  return {
    main: mainData,
    thumbnail,
    blurhash,
    width: mainInfo.width,
    height: mainInfo.height,
  }
}
