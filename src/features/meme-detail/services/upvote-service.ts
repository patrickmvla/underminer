import { db } from '@/server/db'
import { upvotes, memes } from '@/server/db/schema'
import { eq, and, sql } from 'drizzle-orm'

export async function toggleUpvote({
  memeId,
  userId,
}: {
  memeId: string
  userId: string
}) {
  return db.transaction(async (tx) => {
    const existing = await tx.query.upvotes.findFirst({
      where: and(eq(upvotes.memeId, memeId), eq(upvotes.userId, userId)),
    })

    if (existing) {
      // Remove upvote
      await tx.delete(upvotes).where(eq(upvotes.id, existing.id))
      await tx
        .update(memes)
        .set({ upvoteCount: sql`GREATEST(${memes.upvoteCount} - 1, 0)` })
        .where(eq(memes.id, memeId))
      return { upvoted: false }
    } else {
      // Add upvote
      await tx.insert(upvotes).values({ memeId, userId })
      await tx
        .update(memes)
        .set({ upvoteCount: sql`${memes.upvoteCount} + 1` })
        .where(eq(memes.id, memeId))
      return { upvoted: true }
    }
  })
}

export async function hasUserUpvoted({
  memeId,
  userId,
}: {
  memeId: string
  userId: string
}) {
  const existing = await db.query.upvotes.findFirst({
    where: and(eq(upvotes.memeId, memeId), eq(upvotes.userId, userId)),
    columns: { id: true },
  })
  return !!existing
}
