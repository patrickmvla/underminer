# ADR-002: Tech Stack

**Status:** Accepted
**Date:** 2026-03-26
**Decision Makers:** @mvula

## Context

Every tool in Underminer's stack must justify its presence. This is a meme platform, not a financial dashboard — the complexity bar is lower, but the quality bar is not. We ship less code, not worse code.

**Guiding principles:**
- Server-first. The meme is the product — minimize JS shipped to the client.
- Budget-first. Free tiers everywhere. No library chosen for its premium features.
- Simplicity-first. One way to do each thing. No abstraction without a second use case.

---

## Stack Overview

```mermaid
graph TB
    subgraph Runtime["Runtime & Framework"]
        TS["TypeScript"]
        NEXT["Next.js (App Router)"]
        HONO["Hono (API + RPC)"]
    end

    subgraph Data["Data Layer"]
        DRIZZLE["Drizzle ORM"]
        SUPA["Supabase (Postgres only)"]
    end

    subgraph Auth_Layer["Auth"]
        BAUTH["Better Auth<br/>(Google OAuth)"]
    end

    subgraph Storage_Layer["Storage"]
        R2["Cloudflare R2"]
        CFCDN["Cloudflare CDN"]
    end

    subgraph Processing["Image Processing"]
        SHARP["Sharp"]
        TESS["Tesseract.js"]
        BHASH["blurhash"]
    end

    subgraph UI["UI Layer"]
        SHADCN["shadcn/ui (Radix primitives)"]
        TW["Tailwind CSS"]
        TV["TanStack Virtual"]
    end

    subgraph Validation["Validation"]
        ZOD["Zod"]
    end
```

---

## Decisions With Full Reasoning

### 1. TypeScript

**Decision:** TypeScript everywhere — frontend, API, database schema, shared types.

**Why:** The meme upload pipeline flows through validation → processing → R2 → Postgres → API response → React component. A type error at any boundary is a broken image, a missing thumbnail, or a 500 error. TypeScript catches these at compile time.

---

### 2. Next.js (App Router)

**Decision:** Next.js with App Router as the frontend framework. Hono handles all API logic — Next.js does not serve API routes directly.

**Why:**
- Server Components for static content (feed shell, meme cards without interaction)
- `generateMetadata()` for dynamic OG tags per meme — critical for social sharing
- SSR means Google indexes every meme page with full content
- Image optimization via `next/image` (blur placeholder from blurhash, lazy loading, responsive sizes)
- File-based routing with layouts — feed layout persists across navigation
- Vercel deployment is first-class

**Why not a Vite React SPA:**
- Loses SSR → no SEO, no social previews without extra infrastructure
- Loses Server Components → every meme card needs client-side fetch + loading state
- `generateMetadata()` doesn't exist → OG tags require a separate service

**Why Next.js is purely the frontend:**
- Hono is mounted at `app/api/[...route]/route.ts` — one catch-all that delegates to Hono
- Next.js API routes are not used — they're just the mount point
- The API is portable — Hono can be extracted to standalone if needed

---

### 3. Hono (API)

**Decision:** Hono as the API framework, mounted inside Next.js, with Hono RPC for type-safe client calls.

**Why Hono over tRPC:**

| | Hono RPC | tRPC |
|--|---------|------|
| Bundle size (client) | ~2 KB | ~12 KB |
| HTTP standards | Standard REST routes | Custom protocol |
| File uploads | Native `multipart/form-data` | Requires custom adapter |
| External consumers | Any HTTP client | Requires tRPC client |
| Edge runtime | First-class | Works but not native |

**The decisive factor:** Meme uploads use `multipart/form-data`. tRPC's handling of file uploads is awkward — it wasn't designed for binary data. Hono handles multipart natively. Plus, standard REST means the API is consumable by anything (mobile app, CLI tool, external integrations).

**Why Hono over Express:**
- Express doesn't run on edge runtimes
- No built-in RPC or type inference
- ~500 KB vs Hono's ~14 KB

---

### 4. Drizzle ORM

**Decision:** Drizzle as the ORM for Supabase Postgres.

**Why Drizzle over Prisma:**

| | Drizzle | Prisma |
|--|---------|--------|
| Bundle size | ~40 KB | ~800 KB+ (engine binary) |
| Query style | SQL-like | Abstracted |
| Serverless cold start | Fast (pure JS) | Slow (loads binary engine) |
| Generated SQL | 1:1 with what you write | Opaque |
| Edge runtime | Works | Requires Data Proxy |

**The decisive factors:**
1. **Serverless cold start.** Prisma loads a binary engine on each cold start. On Vercel's Hobby tier, this eats into the 10s function timeout. Drizzle is pure JS — negligible startup.
2. **SQL transparency.** For cursor pagination, comment tree queries, and denormalized counter updates, we need to know exactly what SQL hits the database.
3. **Bundle size.** 40 KB vs 800 KB+ — on a platform where the image IS the content, shipping 800 KB of ORM is absurd.

---

### 5. Supabase (Postgres Only)

**Decision:** Supabase as a managed Postgres host. We use ONLY the database — no auth, no storage, no realtime.

**Why "Postgres only":**
- Supabase Auth competes with Better Auth
- Supabase Storage competes with R2
- Using overlapping services from one vendor creates coupling and confusion
- We use Supabase for one thing: a managed Postgres with connection pooling and a dashboard

**Free tier:** 500MB database, 2 projects. Meme metadata is tiny (~500 bytes per meme). 500MB = ~1 million meme records before we need to pay. The images live in R2, not Postgres.

**Why not Neon:** Nearly equivalent. Supabase was chosen for the dashboard (useful during development) and 2 free projects (production + staging).

---

### 6. Better Auth (Google OAuth)

**Decision:** Better Auth with Google OAuth as the only authentication provider.

**Why Better Auth:**

| | Better Auth | Auth.js/NextAuth | Lucia | Clerk |
|--|------------|-----------------|-------|-------|
| Framework coupling | None | Tied to Next.js | None | None |
| Hono integration | First-class plugin | No | Manual | SDK |
| Self-hosted | Yes (our Postgres) | Yes | Yes | No (SaaS) |
| Session storage | Database | Database or JWT | Database | Clerk's servers |
| Cost | $0 | $0 | $0 | $25+/mo after 10K MAU |

**The decisive factor:** Better Auth has a Hono plugin. Our API runs on Hono. This is the natural fit. Sessions live in our Supabase Postgres — no external dependency.

**Why Google OAuth only (no email/password):**
- One-click sign in. Zero friction for users.
- No password storage, no forgot-password flow, no email verification pipeline
- No bot sign-ups (Google accounts are rate-limited and verified)
- Fewer auth attack vectors
- Less code to write and maintain

**If we need more providers later:** Better Auth supports GitHub, Discord, Twitter OAuth. Adding a provider is a config change, not an architecture change.

---

### 7. Cloudflare R2

**Decision:** Cloudflare R2 for all image storage, served via Cloudflare CDN.

**Why R2 over S3:**

| | Cloudflare R2 | AWS S3 |
|--|--------------|--------|
| Storage | $0.015/GB/mo | $0.023/GB/mo |
| Egress | **$0** | $0.09/GB |
| Free tier | 10GB, 10M reads | 5GB, 20K reads |
| CDN | Cloudflare (free, automatic) | CloudFront (paid) |

**The decisive factor is egress.** A meme site is read-heavy — images are uploaded once and viewed thousands of times. With S3, every view costs money. With R2, views are free forever. One viral meme on S3 could cost $50 in bandwidth. On R2: $0.

**Why R2 over Supabase Storage:**
- Supabase Storage free tier: 1GB storage, 2GB bandwidth/month
- 2GB bandwidth = ~4,000 meme views at 500KB each. One good day exhausts the month.
- R2: unlimited bandwidth, 10GB storage.

---

### 8. Sharp (Image Processing)

**Decision:** Sharp for all server-side image manipulation.

**Why Sharp:**
- Fastest Node.js image processing library (libvips under the hood)
- EXIF stripping, resize, format conversion, thumbnail generation in one pipeline
- WebP output at quality 85 = 30-50% smaller than JPEG at equivalent perceived quality
- Runs on Vercel serverless functions

**Why not Cloudflare Image Transformations:** $5/month for 50K transformations. We process at upload time (once), not at request time. Sharp at upload time costs $0.

---

### 9. Tesseract.js (OCR)

**Decision:** Tesseract.js for extracting text from meme images.

**Why:** The OCR text serves three purposes:
1. **Alt text** — accessibility + SEO. Google indexes the text content of every meme.
2. **Future search** — users can search by meme text without manual tagging.
3. **Content signal** — extracted text helps with moderation decisions.

**Trade-offs:**
- Tesseract.js adds ~2s to the upload pipeline for OCR processing
- Accuracy is imperfect on meme fonts (Impact, distorted text, deep-fried memes)
- The WASM binary is ~15MB — must be lazy-loaded, not bundled

**Why not Google Cloud Vision API:** $1.50 per 1,000 images. Tesseract.js is free and runs locally. At our scale, paid OCR is unnecessary. If accuracy becomes critical, swap later.

---

### 10. TanStack Virtual (Virtualized List)

**Decision:** TanStack Virtual for the feed's virtualized scroll.

**Why:** The feed is an infinite scroll of meme cards. Without virtualization, scrolling past 100 memes means 100 DOM nodes, each with an image element. The browser starts to jank.

TanStack Virtual renders only the visible items (~8-12 cards) plus a small overscan buffer. The DOM stays light regardless of how far the user scrolls.

**Why not react-window:** TanStack Virtual is newer, supports dynamic item heights (memes have different aspect ratios), and has better TypeScript types. react-window requires fixed row heights — forcing all memes into the same container size would crop or letterbox them.

**Bundle cost:** ~3 KB gzipped. Worth it.

---

### 11. shadcn/ui + Tailwind CSS

**Decision:** shadcn/ui for UI primitives, Tailwind CSS for styling.

**Why shadcn:**
- Components are copied into the codebase — we own every line
- Radix primitives underneath: accessible Dialog (for meme detail/comments), Dropdown (for sort menu), Tooltip
- Not an npm dependency — no version conflicts, no breaking changes

**Why Tailwind:**
- Zero runtime CSS — all compiled at build time
- Co-located with JSX — styles live next to the component, not in a separate file
- The design system (spacing, colors, typography) is enforced via config

**What we use from shadcn:**
- `Button`, `Dialog`, `DropdownMenu`, `Tooltip`, `Input`, `Textarea`, `Avatar`
- That's it. No data table, no sidebar, no complex compositions.

---

### 12. Zod (Validation)

**Decision:** Zod for all runtime validation — upload payloads, API parameters, comment content.

**Why:** Zod schemas are the single source of truth for:
- API request validation in Hono middleware
- TypeScript type inference (`z.infer<typeof schema>`)
- Form validation (if we add forms beyond the upload flow)

**Bundle cost:** ~14 KB gzipped. Shared across the entire API surface — amortized.

---

## What We Don't Use (And Why)

| Library | Why Not |
|---------|---------|
| TanStack Query | The feed is server-rendered. Cursor pagination is a simple `fetch` in a scroll handler. TanStack Query's caching/refetching model adds complexity for a read-heavy, write-light app. Revisit if we add features that benefit from optimistic updates. |
| Zustand / Jotai | No complex client state. The feed is server-driven. Auth state is in the session cookie. No real-time data streams. If we add real-time comments, we'll reconsider. |
| Framer Motion | CSS handles everything we need: hover transitions, dialog enter/exit (via Radix animation hooks). No layout animations. |
| dayjs / date-fns | `Intl.DateTimeFormat` and `Intl.RelativeTimeFormat` handle "2 hours ago" at 0 KB. |
| An icon library | We need ~10 icons (upvote arrow, comment bubble, download, share, user avatar, admin shield, approve, reject, menu, close). Inline SVGs at 0 KB. No library needed. |
| React Hook Form | One form: the upload form. Native `<form>` + Zod validation is sufficient. If forms proliferate, add RHF. |

---

## Total Client JS Budget

| Category | Library | Gzipped | Justification |
|----------|---------|--------:|--------------|
| Framework | Next.js + React | ~85 KB | The platform |
| API client | Hono RPC | ~2 KB | Type-safe API calls |
| Validation | Zod | ~14 KB | Shared API + form validation |
| Virtualization | TanStack Virtual | ~3 KB | Infinite scroll performance |
| UI primitives | shadcn/ui (Radix) | ~5 KB | Dialog, Dropdown, Tooltip |
| CSS | Tailwind | 0 KB runtime | Build-time only |
| Date formatting | Intl.RelativeTimeFormat | 0 KB | Native API |
| Icons | Inline SVG | 0 KB | ~10 icons, hand-crafted |
| **TOTAL** | | **~109 KB** | |

Under 110 KB gzipped for a full-featured meme platform. The meme image (500 KB average) is heavier than the entire application JavaScript. As it should be.

---

## Consequences

### Positive
- Total client JS under 110 KB — faster than 95% of web apps
- Every library justified by specific need, not popularity
- $0/month infrastructure at launch
- Server-first architecture means SEO works out of the box
- No real-time complexity — simpler to build, test, and debug
- Image processing pipeline produces consistent, optimized output

### Negative
- No real-time features (comments require page refresh to see new ones)
- Tesseract.js OCR is imperfect — some meme text won't extract
- No client-side state management means some interactions feel less instant
- Sharp + Tesseract.js together may push serverless function size limits

### Risks
- Vercel Hobby 10s function timeout constrains upload processing time
- Supabase free tier pauses after inactivity — cold start latency
- TanStack Virtual dynamic height measurement can be finicky with images that load at different times (mitigate: fixed aspect ratio containers with blurhash)
- Google OAuth only means users without Google accounts can't interact
