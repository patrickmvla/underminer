import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { auth } from '@/lib/auth'
import { Errors } from '@/lib/errors'
import {
  getCommentsByMemeId,
  createComment,
  deleteComment,
} from '@/features/comments/services/comment-service'

const commentBody = z.object({
  content: z.string().min(1).max(500),
  parentId: z.string().uuid().nullable().optional(),
})

const memeIdParam = z.object({ memeId: z.string().uuid() })
const commentIdParam = z.object({
  memeId: z.string().uuid(),
  commentId: z.string().uuid(),
})

export const commentRoutes = new Hono()
  .get(
    '/:memeId/comments',
    zValidator('param', memeIdParam),
    async (c) => {
      const { memeId } = c.req.valid('param')
      const items = await getCommentsByMemeId(memeId)
      return c.json({ items })
    },
  )
  .post(
    '/:memeId/comments',
    zValidator('param', memeIdParam),
    zValidator('json', commentBody),
    async (c) => {
      const session = await auth.api.getSession({ headers: c.req.raw.headers })
      if (!session) throw Errors.unauthorized()

      const { memeId } = c.req.valid('param')
      const { content, parentId } = c.req.valid('json')

      const comment = await createComment({
        memeId,
        userId: session.user.id,
        content,
        parentId: parentId ?? null,
      })

      return c.json(comment, 201)
    },
  )
  .delete(
    '/:memeId/comments/:commentId',
    zValidator('param', commentIdParam),
    async (c) => {
      const session = await auth.api.getSession({ headers: c.req.raw.headers })
      if (!session) throw Errors.unauthorized()

      const { commentId } = c.req.valid('param')

      await deleteComment({ commentId, userId: session.user.id })

      return c.json({ success: true })
    },
  )
