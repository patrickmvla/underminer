import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requestId } from 'hono/request-id'
import { AppError } from '@/lib/errors'
import { auth } from '@/lib/auth'
import { db } from '@/server/db'
import { sql } from 'drizzle-orm'
import { feedRoutes } from './routes/feed'
import { memeRoutes } from './routes/meme'
import { uploadRoutes } from './routes/upload'
import { commentRoutes } from './routes/comments'

const app = new Hono().basePath('/api')

// ─── Global middleware ───────────────────────────────────
app.use(requestId())

// ─── Better Auth routes (/api/auth/*) ────────────────────
app.on(['GET', 'POST'], '/auth/*', (c) => {
  return auth.handler(c.req.raw)
})

// ─── Error handlers ─────────────────────────────────────
app.notFound((c) => {
  return c.json(
    {
      error: {
        code: 'NOT_FOUND',
        message: `Route ${c.req.method} ${c.req.path} not found`,
      },
    },
    404,
  )
})

app.onError((err, c) => {
  const reqId = c.get('requestId')

  if (err instanceof HTTPException) {
    return c.json(
      {
        error: { code: 'HTTP_ERROR', message: err.message },
        requestId: reqId,
      },
      err.status,
    )
  }

  if (err instanceof AppError) {
    console.error(`[${err.code}] ${err.message}`, {
      requestId: reqId,
      path: c.req.path,
      method: c.req.method,
      details: err.details,
    })

    return c.json(
      {
        error: err.toObject(),
        requestId: reqId,
      },
      err.statusCode as 400,
    )
  }

  console.error('[UNHANDLED]', {
    requestId: reqId,
    path: c.req.path,
    method: c.req.method,
    error: err.message,
    stack: err.stack,
  })

  return c.json(
    {
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
      requestId: reqId,
    },
    500,
  )
})

// ─── Routes (chained for RPC type inference) ─────────────
const routes = app
  .get('/health', async (c) => {
    try {
      await db.execute(sql`SELECT 1`)
      return c.json({ status: 'ok' as const, db: 'connected' as const, timestamp: Date.now() })
    } catch {
      return c.json({ status: 'degraded' as const, db: 'disconnected' as const, timestamp: Date.now() }, 503)
    }
  })
  .route('/memes', feedRoutes)
  .route('/memes', memeRoutes)
  .route('/memes/upload', uploadRoutes)
  .route('/memes', commentRoutes)

export default app
export type AppType = typeof routes
