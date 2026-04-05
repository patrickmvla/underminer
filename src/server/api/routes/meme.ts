import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { getMemeBySlug } from '@/features/meme-detail/services/meme-detail-service'
import { toggleUpvote, hasUserUpvoted } from '@/features/meme-detail/services/upvote-service'
import { trackDownload } from '@/features/meme-detail/services/download-service'
import { auth } from '@/lib/auth'
import { Errors } from '@/lib/errors'

const slugParam = z.object({ slug: z.string().min(1) })
const memeIdParam = z.object({ memeId: z.string().uuid() })

export const memeRoutes = new Hono()
  .get('/:slug', zValidator('param', slugParam), async (c) => {
    const { slug } = c.req.valid('param')
    const meme = await getMemeBySlug(slug)
    if (!meme) throw Errors.memeNotFound(slug)

    // Check if current user has upvoted
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    const upvoted = session
      ? await hasUserUpvoted({ memeId: meme.id, userId: session.user.id })
      : false

    return c.json({ ...meme, upvoted })
  })
  .post('/:memeId/upvote', zValidator('param', memeIdParam), async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!session) throw Errors.unauthorized()

    const { memeId } = c.req.valid('param')
    const result = await toggleUpvote({ memeId, userId: session.user.id })
    return c.json(result)
  })
  .post('/:memeId/download', zValidator('param', memeIdParam), async (c) => {
    const { memeId } = c.req.valid('param')
    const ip = c.req.header('x-forwarded-for') ?? c.req.header('x-real-ip')
    await trackDownload({ memeId, ipAddress: ip })
    return c.json({ success: true })
  })
