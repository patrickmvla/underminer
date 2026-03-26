import { db } from '@/server/db'
import { memes } from '@/server/db/schema'
import { eq, and } from 'drizzle-orm'

export async function getMemeBySlug(slug: string) {
  const meme = await db.query.memes.findFirst({
    where: and(eq(memes.slug, slug), eq(memes.status, 'approved')),
    with: {
      author: {
        columns: { id: true, name: true, image: true },
      },
    },
  })

  return meme ?? null
}
