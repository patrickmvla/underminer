import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { getFeedMemes } from '@/features/feed/services/meme-service'

const feedQuerySchema = z.object({
  cursor: z.string().optional(),
})

export const feedRoutes = new Hono()
  .get('/', zValidator('query', feedQuerySchema), async (c) => {
    const { cursor } = c.req.valid('query')
    const page = await getFeedMemes(cursor)
    return c.json(page)
  })
