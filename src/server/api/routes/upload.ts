import { Hono } from 'hono'
import { uploadMeme } from '@/features/upload/services/upload-service'
import { auth } from '@/lib/auth'
import { Errors } from '@/lib/errors'

export const uploadRoutes = new Hono()
  .post('/', async (c) => {
    // Auth check
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!session) throw Errors.unauthorized()

    // Parse multipart form
    const formData = await c.req.formData()
    const file = formData.get('file')
    const title = formData.get('title')

    if (!file || !(file instanceof File)) {
      throw new Error('No file provided')
    }

    const meme = await uploadMeme({
      file,
      title: typeof title === 'string' ? title : undefined,
      userId: session.user.id,
      isAdmin: (session.user as any).role === 'admin',
    })

    return c.json({ id: meme.id, slug: meme.slug, status: meme.status }, 201)
  })
