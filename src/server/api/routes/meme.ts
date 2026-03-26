import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { getMemeBySlug } from '@/features/meme-detail/services/meme-detail-service'
import { Errors } from '@/lib/errors'

export const memeRoutes = new Hono()
  .get('/:slug', zValidator('param', z.object({ slug: z.string().min(1) })), async (c) => {
    const { slug } = c.req.valid('param')
    const meme = await getMemeBySlug(slug)
    if (!meme) throw Errors.memeNotFound(slug)
    return c.json(meme)
  })
