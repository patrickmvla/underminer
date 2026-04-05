import { db } from '@/server/db'
import { comments, memes } from '@/server/db/schema'
import { eq, asc, sql } from 'drizzle-orm'
import { Errors } from '@/lib/errors'

const MAX_DEPTH = 7

export async function getCommentsByMemeId(memeId: string) {
  return db.query.comments.findMany({
    where: eq(comments.memeId, memeId),
    orderBy: asc(comments.createdAt),
    with: {
      user: {
        columns: { id: true, name: true, image: true },
      },
    },
  })
}

export async function createComment({
  memeId,
  userId,
  content,
  parentId,
}: {
  memeId: string
  userId: string
  content: string
  parentId?: string | null
}) {
  return db.transaction(async (tx) => {
    let depth = 0
    let resolvedParentId = parentId ?? null

    if (resolvedParentId) {
      const parent = await tx.query.comments.findFirst({
        where: eq(comments.id, resolvedParentId),
        columns: { id: true, depth: true, memeId: true },
      })

      if (!parent) throw Errors.commentNotFound(resolvedParentId)

      // Prevent cross-meme replies
      if (parent.memeId !== memeId) throw Errors.crossMemeReply()

      // Server enforces depth cap: at max depth, keep parent as-is, just cap the depth value
      if (parent.depth >= MAX_DEPTH) {
        depth = MAX_DEPTH
        resolvedParentId = parent.id
      } else {
        depth = parent.depth + 1
      }
    }

    const [comment] = await tx
      .insert(comments)
      .values({
        memeId,
        userId,
        parentId: resolvedParentId,
        content,
        depth,
      })
      .returning()

    await tx
      .update(memes)
      .set({ commentCount: sql`${memes.commentCount} + 1` })
      .where(eq(memes.id, memeId))

    return comment!
  })
}

export async function deleteComment({
  commentId,
  userId,
}: {
  commentId: string
  userId: string
}) {
  const existing = await db.query.comments.findFirst({
    where: eq(comments.id, commentId),
    columns: { id: true, userId: true, deletedAt: true },
  })

  if (!existing) throw Errors.commentNotFound(commentId)
  if (existing.userId !== userId) throw Errors.forbidden()
  if (existing.deletedAt) return existing

  const [updated] = await db
    .update(comments)
    .set({ deletedAt: new Date() })
    .where(eq(comments.id, commentId))
    .returning()

  return updated!
}
