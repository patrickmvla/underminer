# ADR-007: Error Handling

**Status:** Accepted
**Date:** 2026-03-26
**Decision Makers:** @mvula

## Context

Error handling is where production software succeeds or fails. LLMs consistently default to three anti-patterns: no error handling, generic `catch (e) { console.error(e) }`, or over-defensive wrapping that masks bugs. This ADR defines exact patterns for every layer — no ambiguity, no "use your judgment."

This document incorporates patterns from:
- Next.js 16.2 official error handling (including `unstable_retry`, `unstable_catchError`)
- Hono's error propagation model (`onError`, `HTTPException`, streaming errors)
- OpenCode's `NamedError` pattern (typed errors with Zod schemas)
- Vercel's React best practices (expected vs uncaught errors)
- TanStack Query's retry and optimistic rollback patterns

---

## The Fundamental Rule: Two Categories of Errors

This is the official React/Next.js guidance. Mixing these categories is the root cause of most bad error UX.

```mermaid
graph TB
    ERR["Error occurs"]
    TYPE{"Expected or<br/>uncaught?"}

    ERR --> TYPE

    TYPE -->|"Expected<br/>(validation, not found,<br/>auth failure, API error)"| RETURN["Return as value<br/>Never throw"]
    TYPE -->|"Uncaught<br/>(bugs, crashes,<br/>unexpected state)"| THROW["Throw<br/>Let error boundaries catch"]

    RETURN --> R1["Server Action → return { error: '...' }"]
    RETURN --> R2["Server Component → return <ErrorUI /> or notFound()"]
    RETURN --> R3["API route → c.json({ error }, statusCode)"]

    THROW --> T1["During render → error.tsx catches"]
    THROW --> T2["In event handler → local try/catch + useState"]
    THROW --> T3["In startTransition → error boundary catches"]
```

**Expected errors** are normal operational failures — form validation, missing resources, expired sessions, rate limits. These are returned as values, never thrown. The caller decides how to display them.

**Uncaught exceptions** are bugs — null pointer, DB connection lost, unexpected state. These are thrown. Error boundaries catch them and show recovery UI.

---

## Error Types

### The `AppError` Class

Inspired by OpenCode's `NamedError` pattern. All domain errors use typed codes with structured data.

```typescript
// lib/errors.ts

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode,
    public readonly statusCode: number = 500,
    public readonly details?: Record<string, unknown>
  ) {
    super(message)
    this.name = 'AppError'
  }

  /** Serialize for API responses, bus events, logging */
  toObject() {
    return {
      code: this.code,
      message: this.message,
      ...(this.details && { details: this.details }),
    }
  }

  /** Type guard that works on deserialized plain objects */
  static isInstance(input: unknown): input is { code: ErrorCode; message: string } {
    return (
      typeof input === 'object' &&
      input !== null &&
      'code' in input &&
      typeof (input as any).code === 'string'
    )
  }
}

export type ErrorCode =
  | 'MEME_NOT_FOUND'
  | 'COMMENT_NOT_FOUND'
  | 'COMMENT_DEPTH_EXCEEDED'
  | 'UPLOAD_PROCESSING_FAILED'
  | 'R2_UPLOAD_FAILED'
  | 'R2_DELETE_FAILED'
  | 'OCR_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'ALREADY_UPVOTED'
  | 'RATE_LIMITED'
  | 'INVALID_FILE_TYPE'
  | 'FILE_TOO_LARGE'
  | 'INTERNAL_ERROR'

export const Errors = {
  memeNotFound: (id: string) =>
    new AppError(`Meme ${id} not found`, 'MEME_NOT_FOUND', 404),
  commentNotFound: (id: string) =>
    new AppError(`Comment ${id} not found`, 'COMMENT_NOT_FOUND', 404),
  commentDepthExceeded: () =>
    new AppError('Maximum comment depth reached', 'COMMENT_DEPTH_EXCEEDED', 400),
  uploadFailed: (reason: string) =>
    new AppError(`Upload failed: ${reason}`, 'UPLOAD_PROCESSING_FAILED', 500),
  r2Failed: (operation: string, cause?: Error) =>
    new AppError(`R2 ${operation} failed`, 'R2_UPLOAD_FAILED', 502, {
      cause: cause?.message,
    }),
  unauthorized: () =>
    new AppError('Authentication required', 'UNAUTHORIZED', 401),
  forbidden: () =>
    new AppError('Insufficient permissions', 'FORBIDDEN', 403),
  rateLimited: () =>
    new AppError('Rate limit exceeded', 'RATE_LIMITED', 429),
} as const
```

---

## Layer 1: Input Validation (Zod + Hono)

**Rule: Invalid input never reaches business logic.**

Use `@hono/zod-validator` with a custom hook (third argument) to format validation errors consistently. Do not leak raw `ZodError` internals.

```typescript
// server/api/middleware/validate.ts
import { zValidator } from '@hono/zod-validator'
import type { ValidationTargets } from 'hono'
import type { z } from 'zod'

export const validate = <
  Target extends keyof ValidationTargets,
  Schema extends z.ZodSchema
>(target: Target, schema: Schema) => {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      return c.json({
        error: {
          code: 'VALIDATION_ERROR',
          message: `Invalid ${target}`,
          issues: result.error.issues.map(i => ({
            path: i.path.join('.'),
            message: i.message,
          })),
        },
      }, 400)
    }
  })
}
```

```typescript
// Usage in routes
app.post('/memes/upload',
  authMiddleware,
  validate('form', uploadSchema),
  async (c) => {
    const data = c.req.valid('form') // guaranteed valid and typed
    // ...
  }
)
```

---

## Layer 2: Service Errors (Business Logic)

**Rule: Services throw `AppError`. They never return HTTP status codes. They never catch-and-swallow.**

```typescript
// features/meme-detail/services/comment-service.ts

export async function addComment(
  memeId: string,
  userId: string,
  parentId: string | null,
  content: string
) {
  const meme = await db.query.memes.findFirst({
    where: eq(memes.id, memeId),
  })
  if (!meme) throw Errors.memeNotFound(memeId)

  let depth = 0
  if (parentId) {
    const parent = await db.query.comments.findFirst({
      where: eq(comments.id, parentId),
    })
    if (!parent) throw Errors.commentNotFound(parentId)
    depth = Math.min(parent.depth + 1, 3) // flatten at max depth
  }

  const [comment] = await db.insert(comments).values({
    memeId, userId, parentId, content, depth,
  }).returning()

  await db.update(memes)
    .set({ commentCount: sql`${memes.commentCount} + 1` })
    .where(eq(memes.id, memeId))

  return comment
}
```

**What services do NOT do:**
- Catch errors and return `null` (hides bugs, causes NPE downstream)
- Wrap every DB call in try/catch (noise — let the global handler catch)
- Return `{ success: false, error: '...' }` (mixes success/error types — TypeScript can't enforce)
- Log errors (that's the API layer's job)

---

## Layer 3: Hono API Error Handling

### Global Error Handler

**One handler. Routes do not catch their own errors.**

Hono guarantees that `await next()` never throws — errors skip to `onError`. No try/catch needed in middleware around `next()`.

```typescript
// server/api/index.ts
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requestId } from 'hono/request-id'
import { AppError } from '@/lib/errors'

const app = new Hono()

app.use(requestId())

app.onError((err, c) => {
  const reqId = c.get('requestId')

  // Hono's own HTTPException (from auth middleware, validators, etc.)
  if (err instanceof HTTPException) {
    return c.json({
      error: { code: 'HTTP_ERROR', message: err.message },
      requestId: reqId,
    }, err.status)
  }

  // Our typed application errors
  if (err instanceof AppError) {
    console.error(`[${err.code}] ${err.message}`, {
      requestId: reqId,
      path: c.req.path,
      method: c.req.method,
      details: err.details,
    })
    return c.json({
      error: err.toObject(),
      requestId: reqId,
    }, err.statusCode as any)
  }

  // Unknown errors — these are bugs
  console.error('[UNHANDLED]', {
    requestId: reqId,
    path: c.req.path,
    method: c.req.method,
    error: err.message,
    stack: err.stack,
  })

  return c.json({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
    requestId: reqId,
  }, 500)
})

app.notFound((c) => {
  return c.json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${c.req.method} ${c.req.path} not found`,
    },
  }, 404)
})
```

### Route Code (Clean)

```typescript
// ✅ No try/catch — errors propagate to global handler
app.post('/memes/:id/comments',
  authMiddleware,
  validate('json', commentSchema),
  async (c) => {
    const { id } = c.req.param()
    const { content, parentId } = c.req.valid('json')
    const userId = c.get('userId')
    const comment = await addComment(id, userId, parentId, content)
    return c.json(comment, 201)
  }
)
```

### When Local Try/Catch IS Needed: Cleanup

Only when a partial operation needs rollback. Re-throw after cleanup.

```typescript
app.post('/memes/upload', authMiddleware, async (c) => {
  let r2Key: string | undefined

  try {
    const processed = await processImage(file)
    r2Key = await uploadToR2(processed)
    const meme = await saveMemeToDb({ r2Key, ...metadata })
    return c.json(meme, 201)
  } catch (err) {
    // Cleanup orphaned R2 object
    if (r2Key) {
      await deleteFromR2(r2Key).catch((cleanupErr) => {
        console.error(`[R2_CLEANUP_FAILED] ${r2Key}`, cleanupErr)
      })
    }
    throw err // re-throw — global handler takes it
  }
})
```

### Streaming Errors

**Critical: `app.onError` does NOT catch errors inside streaming callbacks.** The stream has already started — the HTTP status is committed.

```typescript
app.get('/stream', (c) => {
  return stream(
    c,
    async (stream) => {
      await stream.write(data)
    },
    (err, stream) => {
      // Third argument — the ONLY way to handle in-stream errors
      console.error('[STREAM_ERROR]', err)
      stream.writeln('Error occurred during stream')
    }
  )
})
```

---

## Layer 4: Next.js Error Boundaries

### File-System Error Boundaries

Every route segment gets its own `error.tsx`. Errors in one segment don't crash siblings.

```mermaid
graph TB
    subgraph Hierarchy["Error Boundary Hierarchy"]
        GLOBAL["global-error.tsx<br/>(root layout errors only)"]
        ROOT_ERR["app/error.tsx<br/>(catches page-level errors)"]
        DETAIL_ERR["app/m/[id]/error.tsx<br/>(catches meme detail errors)"]
        ADMIN_ERR["app/admin/error.tsx<br/>(catches admin errors)"]

        GLOBAL --> ROOT_ERR
        ROOT_ERR --> DETAIL_ERR
        ROOT_ERR --> ADMIN_ERR
    end
```

**Use `unstable_retry()` (Next.js 16.2), not `reset()`.**

`reset()` only clears client error state. `unstable_retry()` calls `router.refresh()` + `reset()` inside `startTransition()` — it re-fetches server data AND re-renders. Use `unstable_retry` for virtually all cases.

```typescript
// app/m/[id]/error.tsx
'use client'
import { useEffect } from 'react'

export default function MemeError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => {
    // Log to Sentry here with error.digest for server-side correlation
    console.error(error)
  }, [error])

  return (
    <div>
      <h2>Couldn't load this meme</h2>
      <p>It might have been removed or the link is broken.</p>
      <button onClick={() => unstable_retry()}>Try again</button>
      <a href="/">Back to feed</a>
    </div>
  )
}
```

```typescript
// app/global-error.tsx — root layout errors (rare)
'use client'

export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  return (
    <html>
      <body>
        <h2>Something went wrong</h2>
        <button onClick={() => unstable_retry()}>Try again</button>
      </body>
    </html>
  )
}
```

### Component-Level Error Boundaries: `unstable_catchError`

For error isolation within a page (not tied to route segments). Use this instead of `react-error-boundary` — it respects `redirect()` and `notFound()` which `react-error-boundary` catches and breaks.

```typescript
// ui/error-boundary.tsx
'use client'
import { unstable_catchError as catchError, type ErrorInfo } from 'next/error'

function ErrorFallback(
  props: { title: string },
  { error, unstable_retry }: ErrorInfo
) {
  return (
    <div>
      <h3>{props.title}</h3>
      <p>{error.message}</p>
      <button onClick={() => unstable_retry()}>Retry</button>
    </div>
  )
}

export default catchError(ErrorFallback)
```

```typescript
// Usage — wrap each independent section
import ErrorBoundary from '@/ui/error-boundary'

export default function MemeDetail({ meme }) {
  return (
    <div>
      <MemeView meme={meme} />
      <ErrorBoundary title="Couldn't load comments">
        <Suspense fallback={<CommentsSkeleton />}>
          <Comments memeId={meme.id} />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}
```

---

## Layer 5: `notFound()` and `redirect()` — Critical Gotchas

### Both throw internally. Never put them inside try/catch.

```typescript
// ❌ redirect() gets caught and swallowed
async function handleAction() {
  try {
    await doSomething()
    redirect('/success') // caught by catch, never fires
  } catch (e) {
    console.error(e)
  }
}

// ✅ redirect() called after try/catch
async function handleAction() {
  try {
    await doSomething()
  } catch (e) {
    return { error: 'Failed' }
  }
  redirect('/success') // only reached on success
}
```

### `notFound()` inside Suspense returns 200, not 404

Once streaming starts, the HTTP status code is committed. If `notFound()` fires after the shell streams, it injects `<meta name="robots" content="noindex">` instead of returning 404.

**Fix: call `notFound()` at page level, before any Suspense.**

```typescript
// ✅ notFound() before Suspense — returns proper 404
export default async function MemePage({ params }: Props) {
  const { id } = await params
  const meme = await getMeme(id)

  if (!meme) notFound() // called before streaming starts

  return (
    <div>
      <MemeView meme={meme} />
      <Suspense fallback={<CommentsSkeleton />}>
        <Comments memeId={id} />
      </Suspense>
    </div>
  )
}
```

---

## Layer 6: Server Action Error Handling

**Expected errors are returned as values, not thrown.** This is official React/Next.js guidance.

```typescript
// features/upload/actions.ts
'use server'

import { z } from 'zod'
import { getSession } from '@/features/auth/config/auth-server'

const uploadSchema = z.object({
  title: z.string().max(200).optional(),
})

export async function submitMeme(prevState: any, formData: FormData) {
  // 1. Authenticate
  const session = await getSession()
  if (!session) {
    return { error: 'You must be signed in to submit a meme' }
  }

  // 2. Validate
  const parsed = uploadSchema.safeParse({
    title: formData.get('title'),
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  // 3. Process
  const file = formData.get('file') as File | null
  if (!file) return { error: 'No file selected' }
  if (file.size > 10 * 1024 * 1024) return { error: 'File must be under 10MB' }

  // 4. Execute (unexpected errors here WILL throw and hit error boundary)
  await processAndUpload(file, parsed.data.title)

  return { success: true }
}
```

```typescript
// features/upload/components/upload-form.tsx
'use client'
import { useActionState } from 'react'
import { submitMeme } from '../actions'

export function UploadForm() {
  const [state, action, pending] = useActionState(submitMeme, null)

  return (
    <form action={action}>
      <input type="file" name="file" accept="image/*" required />
      <input type="text" name="title" placeholder="Title (optional)" />
      {state?.error && <p aria-live="polite" role="alert">{state.error}</p>}
      {state?.success && <p>Meme submitted for review!</p>}
      <button type="submit" disabled={pending}>
        {pending ? 'Uploading...' : 'Submit'}
      </button>
    </form>
  )
}
```

---

## Layer 7: TanStack Query Error Handling

### Infinite Feed — Retry with Backoff

```typescript
const {
  data,
  error,
  isError,
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
  refetch,
} = useInfiniteQuery({
  queryKey: ['memes'],
  queryFn: ({ pageParam }) => fetchMemes({ cursor: pageParam }),
  getNextPageParam: (lastPage) => lastPage.nextCursor,
  initialPageParam: undefined,
  retry: 3,
  retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10000),
})

if (isError) {
  return <FeedError message="Couldn't load memes" onRetry={() => refetch()} />
}
```

### Upvote — Optimistic Update with Rollback

```typescript
const upvoteMutation = useMutation({
  mutationFn: toggleUpvote,
  onMutate: async (memeId) => {
    await queryClient.cancelQueries({ queryKey: ['memes'] })
    const previous = queryClient.getQueryData(['memes'])
    queryClient.setQueryData(['memes'], (old) =>
      optimisticallyToggleUpvote(old, memeId)
    )
    return { previous }
  },
  onError: (_err, _memeId, context) => {
    // Rollback on failure
    if (context?.previous) {
      queryClient.setQueryData(['memes'], context.previous)
    }
    toast.error("Couldn't upvote. Try again.")
  },
  onSettled: () => {
    queryClient.invalidateQueries({ queryKey: ['memes'] })
  },
})
```

### Comment Submit — Cache Invalidation

```typescript
const commentMutation = useMutation({
  mutationFn: submitComment,
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['comments', memeId] })
    reset() // clear form
  },
  onError: () => {
    toast.error("Couldn't post comment. Try again.")
  },
})
```

### Parallel Queries — Prevent Suspension Waterfall

Multiple `useSuspenseQuery` calls in one component create waterfalls — the first suspends before the second starts. Use `useSuspenseQueries` to batch them:

```typescript
// ❌ Waterfall — second query waits for first
const user = useSuspenseQuery({ queryKey: ['user'], queryFn: fetchUser })
const stats = useSuspenseQuery({ queryKey: ['stats'], queryFn: fetchStats })

// ✅ Parallel — both fire simultaneously
const [userQuery, statsQuery] = useSuspenseQueries({
  queries: [
    { queryKey: ['user'], queryFn: fetchUser },
    { queryKey: ['stats'], queryFn: fetchStats },
  ],
})
```

---

## Layer 8: Waterfall Prevention

### Server Components — Parallel Data Fetching

```typescript
// ❌ Sequential — 750ms total
export default async function Page() {
  const meme = await getMeme(id)       // 200ms
  const comments = await getComments(id) // 300ms, waits for meme
  const related = await getRelated(id)   // 250ms, waits for comments
}

// ✅ Parallel — 300ms total (slowest request)
export default async function Page() {
  const [meme, comments, related] = await Promise.all([
    getMeme(id),
    getComments(id),
    getRelated(id),
  ])
}
```

### Partial Failure with `Promise.allSettled`

When some data is non-critical, use `Promise.allSettled` so the page renders with whatever succeeded:

```typescript
const [memeResult, commentsResult] = await Promise.allSettled([
  getMeme(id),      // critical
  getComments(id),  // non-critical
])

if (memeResult.status === 'rejected') throw memeResult.reason // hits error boundary
const meme = memeResult.value
const comments = commentsResult.status === 'fulfilled' ? commentsResult.value : []
```

### Per-Promise `.catch()` — Selective Criticality

```typescript
const [meme, comments] = await Promise.all([
  getMeme(id),                          // critical — let it throw
  getComments(id).catch(() => []),     // non-critical — empty array fallback
])
```

### Suspense Boundaries as Error Isolation

Each Suspense-wrapped section fails independently. Wrap with `ErrorBoundary` + `Suspense`:

```typescript
export default async function MemePage({ params }) {
  const { id } = await params
  const meme = await getMeme(id)
  if (!meme) notFound()

  return (
    <div>
      <MemeView meme={meme} />

      <ErrorBoundary title="Couldn't load comments">
        <Suspense fallback={<CommentsSkeleton />}>
          <Comments memeId={id} />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}
```

If comments fail to load, the meme still displays. The user sees "Couldn't load comments" with a retry button. The error is contained.

### The Preload Pattern — Start Child Fetches Early

When a child component needs data that could be started by the parent:

```typescript
// lib/data.ts
import { cache } from 'react'
export const getComments = cache(async (memeId: string) => {
  return await db.query.comments.findMany({ where: eq(comments.memeId, memeId) })
})

// Preload function — starts the fetch without awaiting
export const preloadComments = (memeId: string) => {
  void getComments(memeId)
}
```

```typescript
// page.tsx — parent starts child's fetch before its own await
export default async function MemePage({ params }) {
  const { id } = await params
  preloadComments(id) // starts comments fetch NOW
  const meme = await getMeme(id) // both run in parallel

  return (
    <div>
      <MemeView meme={meme} />
      <Suspense fallback={<CommentsSkeleton />}>
        <Comments memeId={id} /> {/* cache hit — no new request */}
      </Suspense>
    </div>
  )
}
```

---

## Layer 9: External Service Errors

### R2 — Wrap in AppError

```typescript
export async function uploadToR2(key: string, body: Buffer, contentType: string): Promise<string> {
  try {
    await s3Client.send(new PutObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: key, Body: body, ContentType: contentType }))
    return key
  } catch (cause) {
    throw Errors.r2Failed('upload', cause as Error)
  }
}
```

### Tesseract.js (OCR) — Non-Critical, Swallow with Warning

OCR failure MUST NOT block the upload. This is the one place swallowing an error is correct.

```typescript
export async function extractText(imageBuffer: Buffer): Promise<string> {
  try {
    const { data: { text } } = await Tesseract.recognize(imageBuffer, 'eng')
    return text.trim()
  } catch {
    console.warn('[OCR_FAILED] Continuing without extracted text')
    return ''
  }
}
```

---

## Layer 10: Non-Blocking Logging with `after()`

Error logging and analytics must not block the response. Use Next.js `after()`:

```typescript
import { after } from 'next/server'

app.post('/memes/upload', async (c) => {
  const result = await processUpload(c)

  after(async () => {
    // Runs after response is sent — does not slow down the user
    await logUploadEvent({
      userId: c.get('userId'),
      memeId: result.id,
      processingTime: result.duration,
    })
  })

  return c.json(result, 201)
})
```

---

## API Error Response Format

All API errors follow this shape. No exceptions.

```typescript
{
  "error": {
    "code": "MEME_NOT_FOUND",        // machine-readable, stable
    "message": "Meme abc123 not found" // human-readable, can change
  },
  "requestId": "req_abc123"           // for debugging correlation
}
```

Validation errors include issues:

```typescript
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid json",
    "issues": [
      { "path": "content", "message": "Required" }
    ]
  }
}
```

**Never include:** stack traces, internal paths, DB queries, R2 keys, or the word "something" in error messages.

---

## What NEVER to Do

| Anti-Pattern | Why | Do Instead |
|-------------|-----|-----------|
| `catch (e) { console.error(e) }` | Error swallowed. User sees nothing. | Let it propagate to global handler. |
| `catch (e) { return null }` | Caller doesn't know failure occurred. NPE downstream. | Throw `AppError`. |
| `"Something went wrong"` | Tells user nothing. | Be specific: "Couldn't upload — file too large" |
| try/catch around every DB call | Noise. 90% just re-throw. | One global handler. Services throw. Routes clean. |
| `redirect()` inside try/catch | `redirect()` throws internally — gets caught. | Call `redirect()` after try/catch. |
| `notFound()` inside Suspense | Returns 200, not 404. Status already committed. | Call `notFound()` at page level before Suspense. |
| `react-error-boundary` in Next.js | Catches `redirect()`/`notFound()` and breaks them. | Use `unstable_catchError` from `next/error`. |
| `reset()` in error.tsx | Only clears client state. Doesn't refetch server data. | Use `unstable_retry()` (Next.js 16.2). |
| Stack traces in API responses | Security risk. | Generic message in response. Full stack in server logs. |
| `useEffect` for data fetching | Waterfalls, no cache, no retry, race conditions. | TanStack Query. |
| Sequential `await` for independent data | Waterfall — total time = sum of all requests. | `Promise.all` or separate Suspense boundaries. |
| Multiple `useSuspenseQuery` in one component | First suspends before second starts. | `useSuspenseQueries` to batch. |

---

## Error Handling Decision Tree

```mermaid
graph TB
    START["Error occurs — where?"]

    START --> USER_INPUT["User input?"]
    START --> SERVICE["Business logic?"]
    START --> EXTERNAL["External service?"]
    START --> RENDER["During render?"]
    START --> EVENT["In event handler?"]
    START --> FETCH["Client data fetch?"]

    USER_INPUT --> ZOD["Zod + validate() middleware<br/>→ 400 + structured issues"]

    SERVICE --> EXPECTED{"Expected<br/>failure?"}
    EXPECTED -->|"yes (not found)"| NOTFOUND["throw AppError(404)<br/>or notFound() in page"]
    EXPECTED -->|"no (bug)"| THROW["throw — global handler<br/>catches, returns 500"]

    EXTERNAL --> CRITICAL{"Critical<br/>service?"}
    CRITICAL -->|"R2, DB"| WRAP["Wrap in AppError<br/>→ 502/500"]
    CRITICAL -->|"OCR"| SWALLOW["Log warning<br/>return default<br/>continue"]

    RENDER --> BOUNDARY["error.tsx catches<br/>unstable_retry() to recover"]

    EVENT --> LOCAL["Local try/catch<br/>+ useState for display<br/>OR startTransition (bubbles to boundary)"]

    FETCH --> TANSTACK["TanStack Query<br/>retry 3x with backoff<br/>optimistic rollback on mutations<br/>toast on permanent failure"]
```

---

## Consequences

### Positive
- Consistent error format — clients rely on `error.code` for logic
- No silent failures — every error logged or shown
- Clean route code — zero try/catch noise
- `unstable_retry` re-fetches server data on recovery
- `unstable_catchError` isolates errors per section without breaking `redirect()`/`notFound()`
- Waterfall prevention baked into the architecture via Suspense + `Promise.all` + preload
- Optimistic mutations with automatic rollback via TanStack Query

### Negative
- `AppError` class adds upfront boilerplate
- `unstable_retry` and `unstable_catchError` are marked unstable in Next.js 16.2
- Per-route `error.tsx` files add to the file count
- Error boundary + Suspense boundary composition increases nesting depth

### Risks
- LLMs adding local try/catch out of habit, duplicating the global handler. Mitigation: this ADR as reference, code review.
- `unstable_` APIs may change in future Next.js versions. Mitigation: they're the official recommendation — the prefix indicates API shape may change, not that they're experimental.
- `notFound()` inside Suspense returning 200 is a known Next.js bug. Mitigation: always call at page level.
