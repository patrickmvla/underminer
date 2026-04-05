import sharp from 'sharp'
import { nanoid } from 'nanoid'
import { db } from '@/server/db'
import { memes } from '@/server/db/schema'
import { validateFileSize, validateMagicBytes, validateDimensions } from './file-validator'
import { processImage } from './image-processor'
import { uploadToR2, deleteFromR2 } from './r2-client'

interface UploadInput {
  file: File
  title?: string
  userId: string
  isAdmin: boolean
}

export async function uploadMeme({ file, title, userId, isAdmin }: UploadInput) {
  // 1. Validate file size
  validateFileSize(file.size)

  // 2. Read file into buffer
  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  // 3. Validate magic bytes
  validateMagicBytes(buffer)

  // 4. Validate dimensions
  const metadata = await sharp(buffer).metadata()
  if (!metadata.width || !metadata.height) {
    throw new Error('Could not read image dimensions')
  }
  validateDimensions(metadata.width, metadata.height)

  // 5. Process image (resize, WebP, thumbnail, blurhash)
  const processed = await processImage(buffer)

  // 6. Generate keys
  const slug = nanoid(11)
  const r2Key = `memes/${slug}.webp`
  const r2ThumbnailKey = `memes/${slug}_thumb.webp`

  // 7. Upload to R2
  await uploadToR2(r2Key, processed.main, 'image/webp')
  try {
    await uploadToR2(r2ThumbnailKey, processed.thumbnail, 'image/webp')
  } catch (err) {
    // Cleanup main if thumbnail fails
    await deleteFromR2(r2Key).catch((cleanupErr) => {
      console.error(`[R2_CLEANUP_FAILED] ${r2Key}`, cleanupErr)
    })
    throw err
  }

  // 8. Insert into database — ocrText is null, processed async later
  try {
    const [meme] = await db
      .insert(memes)
      .values({
        slug,
        submittedBy: userId,
        title: title || null,
        r2Key,
        r2ThumbnailKey,
        blurhash: processed.blurhash,
        ocrText: null,
        width: processed.width,
        height: processed.height,
        status: isAdmin ? 'approved' : 'pending',
      })
      .returning()

    return meme!
  } catch (err) {
    // Cleanup R2 objects if DB insert fails
    await Promise.all([
      deleteFromR2(r2Key).catch((e) =>
        console.error(`[R2_CLEANUP_FAILED] ${r2Key}`, e),
      ),
      deleteFromR2(r2ThumbnailKey).catch((e) =>
        console.error(`[R2_CLEANUP_FAILED] ${r2ThumbnailKey}`, e),
      ),
    ])
    throw err
  }
}
