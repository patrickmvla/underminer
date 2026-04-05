import { db } from '@/server/db'
import { downloads, memes } from '@/server/db/schema'
import { eq, sql } from 'drizzle-orm'
import crypto from 'crypto'

export async function trackDownload({
  memeId,
  ipAddress,
}: {
  memeId: string
  ipAddress?: string
}) {
  const ipHash = ipAddress
    ? crypto.createHash('sha256').update(ipAddress).digest('hex').slice(0, 16)
    : null

  await db.insert(downloads).values({ memeId, ipHash })

  await db
    .update(memes)
    .set({ downloadCount: sql`${memes.downloadCount} + 1` })
    .where(eq(memes.id, memeId))
}
