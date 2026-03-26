import { db } from '@/server/db'
import { memes } from '@/server/db/schema'
import { and, eq, lt, desc } from 'drizzle-orm'

const PAGE_SIZE = 20

export async function getFeedMemes(cursor?: string) {
  const cursorDate = cursor ? new Date(cursor) : undefined

  const rows = await db.query.memes.findMany({
    where: cursorDate
      ? and(eq(memes.status, 'approved'), lt(memes.createdAt, cursorDate))
      : eq(memes.status, 'approved'),
    orderBy: desc(memes.createdAt),
    limit: PAGE_SIZE + 1,
    with: {
      author: {
        columns: { id: true, name: true, image: true },
      },
    },
  })

  const hasMore = rows.length > PAGE_SIZE
  const items = hasMore ? rows.slice(0, PAGE_SIZE) : rows
  const nextCursor = hasMore ? items[items.length - 1]!.createdAt.toISOString() : null

  return { items, nextCursor }
}

export type FeedPage = Awaited<ReturnType<typeof getFeedMemes>>
export type FeedMeme = FeedPage['items'][number]
