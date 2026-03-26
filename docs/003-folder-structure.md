# ADR-003: Folder Structure

**Status:** Accepted
**Date:** 2026-03-26
**Decision Makers:** @mvula

## Context

Underminer is a focused meme platform with a small surface area: feed, meme detail, comments, upload, admin. The folder structure must:

1. Make it obvious where to find and put code
2. Keep the project navigable as it grows from MVP to full features
3. Separate server-side infrastructure from UI components
4. Support the Hono-inside-Next.js architecture (ADR-001)

Underminer is simpler than a multi-feature financial platform. The folder structure should reflect this — **feature-based colocation without over-organizing a small codebase.**

---

## Decision

**Hybrid structure.** Feature-based colocation for distinct features (feed, meme detail, comments, admin, auth), shared server infrastructure in `server/`, shared UI primitives in `ui/`.

---

## Full Structure

```mermaid
graph TB
    subgraph Root["underminer/"]
        subgraph Src["src/"]
            APP["app/<br/>Next.js pages + layouts<br/>(thin — composition only)"]
            FEAT["features/<br/>4 feature modules"]
            SERVER["server/<br/>shared infrastructure<br/>(db, middleware, routing, storage)"]
            UI["ui/<br/>shared components<br/>(meme card, comment tree, shadcn)"]
            LIB["lib/<br/>shared utilities<br/>(types, validators, constants)"]
        end

        DOCS["docs/<br/>Architecture Decision Records"]
    end

    APP -->|"imports components from"| FEAT
    FEAT -->|"imports primitives from"| UI
    FEAT -->|"imports utils from"| LIB
    FEAT -->|"registers routes in"| SERVER
    SERVER -->|"imports schemas from"| LIB
    UI -->|"imports utils from"| LIB
```

### `src/app/` — Next.js Pages (Thin Composition Layer)

Pages import feature components, pass server data as props, and define layouts. No business logic.

```
src/app/
├── layout.tsx                        ← root layout: providers, fonts, global styles
├── page.tsx                          ← home: the feed
├── m/
│   └── [id]/
│       └── page.tsx                  ← meme detail + comments
├── submit/
│   └── page.tsx                      ← meme upload form (auth required)
├── admin/
│   └── page.tsx                      ← approval queue (admin only)
└── api/
    └── [...route]/
        └── route.ts                  ← Hono mount point (5 lines)
```

**Why pages are thin:**

```tsx
// src/app/page.tsx — the feed
import { MemeFeed } from '@/features/feed/components/meme-feed'
import { getInitialMemes } from '@/features/feed/services/meme-service'

export default async function HomePage() {
  const memes = await getInitialMemes()
  return <MemeFeed initialData={memes} />
}
```

The page does two things: fetches initial data on the server, renders a feature component. That's it.

**Why `/m/[id]` not `/meme/[id]`:** Short URLs are shareable. `underminer.app/m/x7k2` is better than `underminer.app/meme/x7k2` for Discord, Twitter, and SMS. The `m` prefix is unambiguous.

---

### `src/features/` — Feature Modules

Each feature is self-contained. A feature can import from `ui/`, `lib/`, and `server/`, but never from another feature.

```
src/features/
├── feed/
│   ├── components/
│   │   ├── meme-feed.tsx             ← 'use client' — useInfiniteQuery + TanStack Virtual
│   │   ├── meme-card.tsx             ← Server Component — displays meme data, zero JS
│   │   ├── upvote-button.tsx         ← 'use client' — useMutation optimistic toggle
│   │   └── sort-toggle.tsx           ← New | Hot | Top (future)
│   ├── hooks/
│   │   ├── use-infinite-memes.ts     ← useInfiniteQuery with cursor pagination
│   │   └── use-upvote.ts             ← useMutation + optimistic cache update
│   ├── services/
│   │   └── meme-service.ts           ← DB queries (called by Server Components + Hono routes)
│   └── types.ts
│
├── meme-detail/
│   ├── components/
│   │   ├── meme-view.tsx             ← full meme + metadata
│   │   ├── comment-section.tsx       ← comment tree + input
│   │   ├── comment-thread.tsx        ← recursive threaded comment
│   │   └── comment-input.tsx         ← new comment form
│   ├── hooks/
│   │   ├── use-comments.ts           ← fetch + tree building
│   │   └── use-comment-submit.ts     ← submit with optimistic insert
│   ├── services/
│   │   ├── comment-service.ts        ← comment CRUD + depth logic
│   │   └── download-service.ts       ← R2 stream + counter increment
│   └── types.ts
│
├── upload/
│   ├── components/
│   │   ├── upload-form.tsx            ← drag-and-drop + file input
│   │   ├── upload-preview.tsx         ← preview before submit
│   │   └── upload-progress.tsx        ← processing state feedback
│   ├── services/
│   │   ├── image-processor.ts         ← Sharp pipeline (resize, webp, exif, blurhash)
│   │   ├── ocr-service.ts             ← Tesseract.js text extraction
│   │   └── r2-client.ts               ← R2 upload via S3 API
│   └── types.ts
│
├── admin/
│   ├── components/
│   │   ├── approval-queue.tsx         ← grid of pending memes
│   │   └── admin-meme-card.tsx        ← meme card with approve/reject
│   ├── services/
│   │   └── admin-service.ts           ← approval logic + R2 cleanup on reject
│   └── types.ts
│
└── auth/
    ├── components/
    │   ├── sign-in-button.tsx          ← Google OAuth trigger
    │   └── user-menu.tsx               ← avatar + dropdown (sign out)
    └── types.ts
```

**Key pattern: features own services, components, hooks. Hono routes live under `server/`.**

A Server Component calls the service directly (same server, no HTTP). The Hono route also calls the service (for client-side RPC). Two consumers, one service, no duplication.

```
Server Component (page.tsx) → features/*/services/ → DB
Client Component → RPC → server/api/routes/ → features/*/services/ → DB
```

---

### `src/server/` — Server Infrastructure + API Routes

All Hono routes, middleware, and DB infrastructure. Routes are thin — they validate input, call a feature service, and return JSON.

```
src/server/
├── api/
│   ├── index.ts                      ← Hono app, global middleware, error handlers, mounts routes
│   ├── routes/
│   │   ├── feed.ts                   ← GET /api/memes (calls feed service)
│   │   ├── meme.ts                   ← GET /api/memes/:id (calls meme-detail service)
│   │   ├── comments.ts              ← GET/POST /api/memes/:id/comments
│   │   ├── download.ts              ← GET /api/memes/:id/download
│   │   ├── upload.ts                ← POST /api/memes/upload
│   │   └── admin.ts                 ← PATCH /api/admin/memes/:id
│   └── middleware/
│       ├── auth.ts                   ← session validation middleware
│       ├── admin.ts                  ← admin role check middleware
│       └── rate-limit.ts             ← basic rate limiting
└── db/
    ├── index.ts                      ← Drizzle client (Supabase connection string)
    ├── schema.ts                     ← all table definitions + relations
    └── migrations/                   ← Drizzle-generated SQL migrations
```

**Why routes live under `server/`, not `features/`:** Hono routes are server infrastructure — they handle HTTP concerns (validation, status codes, response formatting). Business logic lives in feature services. This separation means a feature service can be called by a Server Component (no HTTP) or by a Hono route (HTTP) without any coupling to the transport layer.

**Why routes are thin:**

```typescript
// src/server/api/routes/feed.ts — thin route, calls service
import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { getFeedMemes } from '@/features/feed/services/meme-service'

export const feedRoutes = new Hono()
  .get('/', zValidator('query', z.object({ cursor: z.string().optional() })), async (c) => {
    const { cursor } = c.req.valid('query')
    const page = await getFeedMemes(cursor)
    return c.json(page)
  })
**How routes get mounted in `server/api/index.ts`:**

```typescript
import { feedRoutes } from './routes/feed'
import { commentRoutes } from './routes/comments'
// ...

const routes = app
  .get('/health', ...)
  .route('/memes', feedRoutes)
  .route('/memes', commentRoutes)
  // ... all chained for RPC type inference

export default app
export type AppType = typeof routes
```

---

### `src/ui/` — Shared Visual Primitives

Components used by 2+ features. These are the building blocks.

```
src/ui/
├── meme-image.tsx                    ← image with blurhash placeholder + lazy load
├── upvote-button.tsx                 ← upvote arrow with count
├── interaction-bar.tsx               ← upvotes + comments + downloads row
├── user-avatar.tsx                   ← Google avatar with fallback
├── time-ago.tsx                      ← "2h ago" via Intl.RelativeTimeFormat
└── components/                       ← shadcn overrides
    ├── button.tsx
    ├── dialog.tsx
    ├── dropdown-menu.tsx
    ├── input.tsx
    ├── textarea.tsx
    ├── tooltip.tsx
    └── avatar.tsx
```

**Rule:** If a component is used by only one feature, it stays in that feature's `components/` folder. It graduates to `ui/` only when a second feature needs it.

**Server/Client boundary rule:** All components are Server Components by default. No file gets `'use client'` unless it directly uses hooks, event handlers, or browser APIs. Interactive leaf nodes (buttons, forms, scroll triggers) are extracted into their own Client Component files — the parent stays server-rendered. File naming convention: no suffix needed for Server Components, but `'use client'` directive at the top makes it obvious when reading.

---

### `src/lib/` — Shared Utilities

Zero feature-specific logic. Types, validators, and constants.

```
src/lib/
├── types/
│   ├── meme.ts                       ← Meme, MemeWithCounts, MemeStatus
│   ├── comment.ts                    ← Comment, CommentTree
│   └── api.ts                        ← ApiResponse<T>, CursorPage<T>
├── validators/
│   └── shared.ts                     ← reusable Zod schemas (pagination, IDs)
├── constants/
│   └── config.ts                     ← max file size, allowed formats, depth cap
└── utils/
    ├── format.ts                     ← relative time formatting
    └── cn.ts                         ← tailwind-merge utility
```

---

## Dependency Rules

```mermaid
graph TD
    APP["app/ (pages)"] -->|"imports"| FEAT["features/"]
    APP -->|"imports"| UI["ui/"]

    FEAT -->|"imports"| UI
    FEAT -->|"imports"| LIB["lib/"]
    FEAT -->|"imports"| SERVER_DB["server/db"]
    FEAT -->|"registers routes in"| SERVER_API["server/api"]

    UI -->|"imports"| LIB

    SERVER_API -->|"imports"| LIB
    SERVER_DB -->|"imports"| LIB

    FEAT -.->|"NEVER imports"| FEAT2["another feature"]
    UI -.->|"NEVER imports"| FEAT
    LIB -.->|"NEVER imports"| FEAT
    LIB -.->|"NEVER imports"| UI
    SERVER_DB -.->|"NEVER imports"| FEAT
```

| From | Can Import | Cannot Import |
|------|-----------|---------------|
| `app/` (pages) | `features/`, `ui/`, `lib/` | `server/` directly |
| `features/*` | `ui/`, `lib/`, `server/db`, register in `server/api` | Other `features/*` |
| `ui/` | `lib/` | `features/`, `server/` |
| `lib/` | Nothing (leaf node) | Everything |
| `server/` | `lib/` | `features/`, `ui/`, `app/` |

---

## Path Aliases

```json
// tsconfig.json
{
  "compilerOptions": {
    "paths": {
      "@/*": ["./src/*"],
      "@/features/*": ["./src/features/*"],
      "@/ui/*": ["./src/ui/*"],
      "@/lib/*": ["./src/lib/*"],
      "@/server/*": ["./src/server/*"]
    }
  }
}
```

---

## Consequences

### Positive
- Feature isolation: adding a new feature = create one folder
- Clear code ownership: a PR touching `features/upload/` is an upload change
- Thin pages mean the `app/` directory stays minimal
- Dependency rules prevent import spaghetti
- Small enough to navigate entirely in an IDE sidebar

### Negative
- Feature boundary requires discipline — lazy code goes in the wrong feature
- `server/db/schema.ts` is one file (Drizzle FK constraint)
- Five features is small enough that a flat structure would also work — this is an investment in future growth

### Risks
- Over-organization for a small project. If the total file count stays under 50, the folder structure is overhead. Mitigation: only create folders when files exist, never create empty placeholder folders.
- Cross-feature state sharing (e.g., auth state) may create awkward import paths. Mitigation: auth state flows through middleware and session cookies, not cross-feature imports.
