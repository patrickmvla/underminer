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
        QUERY["TanStack Query"]
        ZUS["Zustand (client state)"]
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
        LUCIDE["Lucide Icons"]
    end

    subgraph Forms_Utils["Forms & Utilities"]
        RHF["React Hook Form + Zod resolver"]
        DATEFNS["date-fns"]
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

**Server Components First — `'use client'` is earned, not default:**

Everything is a Server Component until it physically cannot be. This is non-negotiable. The mental model:

| Needs | Component Type | Example |
|-------|---------------|---------|
| Data fetching, DB queries, metadata | Server Component | Feed page, meme detail page, admin queue |
| Static display of props | Server Component | Meme card (receives data from parent), comment thread (renders tree), interaction bar (displays counts) |
| User interaction (click, input, state) | Client Component | Upvote button (toggle state), comment input (form), upload form (drag-and-drop), sign-in button |
| Browser APIs (IntersectionObserver, clipboard) | Client Component | Infinite scroll trigger, copy link |

**The rule:** A `'use client'` boundary should be as deep in the tree as possible. The feed page is a Server Component. The meme card is a Server Component. Only the upvote button *inside* the card is a Client Component. This means:
- The entire feed HTML is server-rendered — zero JS needed to display memes
- Google sees full content on first request — SEO works without hydration
- Client JS is only shipped for interactive leaf nodes (buttons, forms, scroll triggers)
- TTI is minimized — the page is readable before any JS loads

**Anti-pattern to avoid:** Slapping `'use client'` at the page level because one child needs `onClick`. Instead, extract the interactive part into its own Client Component and keep the parent as a Server Component.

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

**Hono RPC — End-to-End Type Safety:**

We use Hono RPC for type-safe API calls from the client. The RPC client (`hc`) infers request/response types directly from route definitions — no code generation, no schema syncing, no drift.

```
Server: app.get('/memes', zValidator('query', schema), handler)
                                      ↓ TypeScript infers
Client: client.memes.$get({ query: { cursor: '...' } })
                                      ↓ fully typed response
const data = await res.json()  // { memes: Meme[], nextCursor: string | null }
```

**Critical RPC rules:**
1. **All routes MUST be chained** — `.get().post().put()` on the same expression. Statement-style (`app.get()` on separate lines) loses type information.
2. **Export `typeof routes`**, not `typeof app` — the variable capturing chained calls carries the types.
3. **`zValidator` input types propagate to the client automatically** — the RPC client knows the exact Zod schema shape.
4. **Never use `c.notFound()` in route handlers** — it returns an untyped response. Use `c.json({ error }, 404)`.
5. **RPC client initialized at `src/lib/rpc.ts`** with `hc<AppType>('/api')` and `credentials: 'include'` for session cookies.

**Integration with TanStack Query:**

```typescript
// RPC calls wrap naturally in TanStack Query
const { data } = useInfiniteQuery({
  queryKey: ['memes'],
  queryFn: async ({ pageParam }) => {
    const res = await client.memes.$get({ query: { cursor: pageParam } })
    if (!res.ok) throw new Error('Failed to fetch memes')
    return res.json()
  },
  getNextPageParam: (lastPage) => lastPage.nextCursor,
})
```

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

### 10. TanStack Query (Data Fetching + Infinite Scroll)

**Decision:** TanStack Query for all client-side data fetching, infinite scroll pagination, and mutation management.

**Why:** The feed is the product. Infinite scroll with cursor pagination is the core UX. TanStack Query's `useInfiniteQuery` is purpose-built for this — it manages cursor state, page caching, background refetching, and deduplication out of the box.

**What it handles:**

| Use Case | TanStack Query API | Why Not Manual |
|----------|-------------------|----------------|
| Infinite feed scroll | `useInfiniteQuery` with `getNextPageParam` | Manual cursor state, fetch dedup, race conditions, error/retry — you'd reimplement 80% of React Query |
| Upvote toggle | `useMutation` with `onMutate` (optimistic update) | Optimistic rollback on failure is subtle. `useMutation` + `queryClient.setQueryData` handles it in ~10 lines |
| Comment submission | `useMutation` with cache invalidation | After posting a comment, invalidate the comment query so the new comment appears instantly |
| Meme detail data | `useQuery` with `initialData` from SSR | Server Component fetches initial data, passes to Client Component as `initialData`. No loading spinner on first render, background refetch keeps it fresh. |

**The infinite scroll pattern:**

```typescript
const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
  queryKey: ['memes'],
  queryFn: ({ pageParam }) => fetchMemes({ cursor: pageParam, limit: 20 }),
  getNextPageParam: (lastPage) => lastPage.nextCursor,
  initialPageParam: undefined,
})
```

Combined with an IntersectionObserver on a sentinel element near the bottom of the feed, this triggers `fetchNextPage()` as the user scrolls — no `useEffect` data fetching, no manual state management.

**Server Component + TanStack Query integration:**

The initial feed data is fetched in a Server Component (zero client JS, SEO-friendly). When the Client Component mounts for interaction (scroll, upvote), TanStack Query takes over with `initialData` — no loading state, no flash of empty content:

```tsx
// page.tsx — Server Component
export default async function HomePage() {
  const initialMemes = await getInitialMemes() // server-side DB query
  return <MemeFeed initialData={initialMemes} /> // pass to client
}

// meme-feed.tsx — Client Component
'use client'
function MemeFeed({ initialData }) {
  const query = useInfiniteQuery({
    queryKey: ['memes'],
    queryFn: fetchMemes,
    initialData: { pages: [initialData], pageParams: [undefined] },
    // ...
  })
}
```

**Why not `useEffect` + `fetch`:**
- No deduplication — multiple components fetching the same data make multiple requests
- No cache — navigating back to the feed refetches everything
- No background refetch — stale data until manual refresh
- No optimistic mutations — upvote/comment requires manual state juggling
- No retry logic — one failed request shows an error permanently
- Race conditions — fast scrolling can cause out-of-order page loads

**Bundle cost:** ~14 KB gzipped. Justified by replacing hundreds of lines of manual fetch/state/cache logic.

---

### 11. TanStack Virtual (DOM Virtualization)

**Decision:** TanStack Virtual for virtualizing the feed's DOM nodes.

**Why:** TanStack Query handles fetching pages of memes. TanStack Virtual handles the DOM problem — without it, scrolling past 100 memes means 100 DOM nodes with image elements. The browser jank.

TanStack Virtual renders only visible items (~8-12 cards) plus an overscan buffer. The DOM stays light regardless of scroll depth. Together with TanStack Query's `useInfiniteQuery`, the architecture becomes:

```
useInfiniteQuery (data layer)     → manages pages of memes, cursor state, cache
       ↓ flattened pages
TanStack Virtual (DOM layer)      → renders only visible cards (~12 DOM nodes)
       ↓ visible items
Meme cards with lazy-loaded images → blurhash → WebP from CDN
```

**Why not react-window:** TanStack Virtual supports dynamic item heights (memes have different aspect ratios) and better TypeScript types. react-window requires fixed row heights — forcing all memes into the same container size would crop or letterbox them.

**Bundle cost:** ~3 KB gzipped. Worth it.

---

### 11. shadcn/ui + Tailwind CSS

**Decision:** shadcn/ui for UI primitives, Tailwind CSS for styling.

**Why shadcn:**
- Components are copied into the codebase — we own every line
- Radix primitives underneath: accessible Dialog (for meme detail/comments), Dropdown (for sort menu), Tooltip
- Not an npm dependency — no version conflicts, no breaking changes

**How we use shadcn — structural base, not visual identity:**
- Every shadcn component gets its styles **heavily rewritten**. We use Radix primitives for accessibility, focus management, and keyboard navigation. The default Tailwind classes are scaffolding to be replaced.
- The final product must be **visually indistinguishable from shadcn defaults.** If someone looks at the site and says "oh, shadcn" — we failed. We are senior frontend engineers with deep CSS knowledge. No AI slop.
- Custom animations, intentional easing curves, pixel-level spacing. No generic card-with-rounded-corners energy.
- When Tailwind gets verbose (15+ classes), extract to CSS modules or `@apply`. Readability > convenience.

**Why Tailwind:**
- Zero runtime CSS — all compiled at build time
- Co-located with JSX — styles live next to the component, not in a separate file
- The design system (spacing, colors, typography) is enforced via config
- Tailwind is a tool, not the design. Custom CSS takes over where utilities fall short.

**What we use from shadcn:**
- `Button`, `Dialog`, `DropdownMenu`, `Tooltip`, `Input`, `Textarea`, `Avatar`
- That's it. No data table, no sidebar, no complex compositions.

---

### 12. Zod (Validation)

**Decision:** Zod for all runtime validation — upload payloads, API parameters, comment content.

**Why:** Zod schemas are the single source of truth for:
- API request validation in Hono middleware
- TypeScript type inference (`z.infer<typeof schema>`)
- Form validation via `@hookform/resolvers/zod` (Zod already in the bundle — resolver adds ~1.3 KB)

**Bundle cost:** ~14 KB gzipped. Shared across the entire API surface — amortized.

---

### 13. Zustand (Client State)

**Decision:** Zustand for all client-side state that doesn't belong in TanStack Query's server-state cache.

**Why:** TanStack Query owns server state (memes, comments, user data). Zustand owns everything else:

| State | Owner | Why |
|-------|-------|-----|
| Feed data, comments, meme detail | TanStack Query | Server-derived, cacheable, refetchable |
| Upload progress, form draft state | Zustand | Client-only, ephemeral |
| UI preferences (sort mode, theme toggle future) | Zustand | Persisted to localStorage, no server equivalent |
| Auth-adjacent UI state (modal open, redirect target) | Zustand | Client-only, transient |

**Why Zustand over Jotai:**
- `useSyncExternalStore` under the hood — no tearing in React 19 concurrent mode
- ~1.2 KB gzipped — lighter than Jotai (~3 KB)
- Simple store model — one object with actions. No atom graph complexity for our use case.

**Why not just React Context:** Context re-renders every consumer when any value changes. Zustand selectors (`useStore(s => s.sortMode)`) only re-render when the selected value changes. For UI state accessed by multiple components, this matters.

**Bundle cost:** ~1.2 KB gzipped.

---

### 14. React Hook Form + Zod Resolver (Forms)

**Decision:** React Hook Form for all form handling — upload form, comment input, admin actions.

**Why:**
- **Uncontrolled inputs** — minimal re-renders on keystroke. The upload form with file input, title field, and preview state benefits from this.
- **Zod resolver** — Zod is already in the bundle for API validation. The resolver adds ~1.3 KB to connect RHF to our existing schemas. One source of truth for validation on both client and server.
- **`useFormState` integration** — pending states, error display, reset after successful submit.

**Forms in Underminer:**
- Upload form (file input + optional title + preview)
- Comment input (textarea + submit)
- Admin approve/reject (batch actions)
- Future: settings, profile

**Why not native `<form>` + Zod:** Viable for one form. We have 3+ forms with different validation rules, loading states, and error handling. We'd reimplement 70% of RHF.

**Bundle cost:** ~11.5 KB gzipped (RHF ~10.2 KB + Zod resolver ~1.3 KB).

---

### 15. date-fns (Date Formatting)

**Decision:** date-fns for all date and time formatting.

**Why:**
- `formatDistanceToNow(date)` → "2 hours ago" — the primary use case for timestamps on memes and comments
- `format(date, 'MMM d, yyyy')` → "Mar 26, 2026" — for admin dashboard, meme detail metadata
- Tree-shakeable — only import the functions you use. `formatDistanceToNow` + `format` ≈ 3-4 KB gzipped.
- Mature, well-typed, no surprises.

**Why date-fns over dayjs:** date-fns is fully tree-shakeable by design (each function is a separate import). dayjs requires plugins that aren't always tree-shaken cleanly. For our 2-3 function use case, date-fns ships less code.

**Why date-fns over native `Intl.RelativeTimeFormat`:** `Intl.RelativeTimeFormat` requires manual calculation of the right unit ("2 hours" vs "3 days" vs "1 month") — you write ~30 lines of unit-selection logic. `formatDistanceToNow` handles this in one call. The 3 KB cost buys correctness and readability.

**Bundle cost:** ~3-4 KB gzipped (tree-shaken to used functions only).

---

### 16. Lucide Icons

**Decision:** Lucide React for all UI icons.

**Why:**
- ~1,500 icons — covers every UI need (arrow-up, message-circle, download, share, shield, check, x, menu, user, image, plus, search)
- Tree-shakeable — each icon is a named import. Only the icons you use ship to the client.
- Consistent 24px stroke-based design — clean, minimal, matches the "quiet UI" philosophy
- 1:1 match with shadcn/ui's default icon set — zero friction integrating with our shadcn components
- Well-maintained, MIT licensed, 250+ contributors

**Why Lucide over Phosphor:** Phosphor has 6 weights and 9,000 icons — overkill for a meme site that needs ~15 icons. Lucide's single consistent weight is a feature, not a limitation. Simpler design system, fewer decisions per icon usage.

**Why Lucide over inline SVGs:** With ~15 icons across multiple components, inline SVGs become a maintenance burden — duplicate SVG paths, inconsistent sizing, no central icon catalog. Lucide gives us a consistent API (`<ArrowUp size={20} />`) at ~0.5 KB per icon.

**Bundle cost:** ~0.5 KB per icon × ~15 icons = ~7.5 KB gzipped.

---

### 17. Suspense (Streaming & Loading States)

**Decision:** React Suspense as the primary mechanism for loading states and streaming SSR.

**Why:** Suspense is not a library — it's a React primitive. But it's an architectural choice that replaces the traditional loading state pattern:

```tsx
// ❌ Traditional — manual loading state in Client Component
'use client'
function Comments({ memeId }) {
  const [comments, setComments] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => { fetch(...).then(...) }, [])
  if (loading) return <Skeleton />
  return <CommentList comments={comments} />
}

// ✅ Suspense — Server Component with streaming
async function MemeDetail({ id }) {
  const meme = await getMeme(id) // fast — renders immediately
  return (
    <div>
      <MemeView meme={meme} />
      <Suspense fallback={<CommentsSkeleton />}>
        <Comments memeId={id} />  {/* streams in when ready */}
      </Suspense>
    </div>
  )
}
```

**Where we use Suspense:**

| Location | Boundary | Fallback | Why |
|----------|----------|----------|-----|
| Meme detail page | Around `<Comments>` | Comment skeleton | Meme loads instantly, comments stream in |
| Feed page | Around `<MemeFeed>` | Feed skeleton cards | Static shell renders immediately from SSR |
| Admin queue | Around `<PendingGrid>` | Grid skeleton | Admin layout renders, memes load |
| Upload form | Around `<UploadPreview>` | Spinner | Form shell renders, image preview processes |

**How it works with Next.js 16 SSR streaming:**
1. Server renders the static shell (layout, headers, Suspense fallbacks) and flushes immediately
2. User sees the skeleton/fallback instantly (TTFB is just the shell)
3. As async data resolves, HTML chunks stream in and replace fallbacks
4. No client-side loading spinners for the initial load — streaming handles it

**Suspense + TanStack Query on subsequent navigations:** After the initial SSR, client-side navigations use TanStack Query's own loading/pending states. Suspense handles the server-rendered first paint; TanStack Query handles client-side interactions.

---

## What We Don't Use (And Why)

| Library | Why Not |
|---------|---------|
| Framer Motion | CSS handles hover transitions, dialog enter/exit (Radix animation hooks), and upvote button feedback. No layout animations needed. 30-47 KB for effects we can do in 3 lines of CSS. |
| Jotai | Zustand is lighter (1.2 KB vs 3 KB), uses `useSyncExternalStore` (no tearing in React 19), and our client state is simple enough that atom graphs add no value. |
| dayjs | date-fns is more tree-shakeable for our 2-3 function use case. dayjs plugins don't always tree-shake cleanly. |
| Phosphor Icons | 9,000 icons and 6 weights are overkill. Lucide's 1,500 icons with one consistent weight is simpler and matches shadcn's defaults. |

---

## Total Client JS Budget

| Category | Library | Gzipped | Justification |
|----------|---------|--------:|--------------|
| Framework | Next.js + React | ~85 KB | The platform |
| Data fetching | TanStack Query | ~14 KB | Infinite scroll, optimistic mutations, cache |
| Validation | Zod | ~14 KB | Shared API + form + server validation |
| Forms | React Hook Form + Zod resolver | ~11.5 KB | Upload form, comment input, admin actions |
| Icons | Lucide React (~15 icons) | ~7.5 KB | Tree-shaken, consistent stroke design |
| UI primitives | shadcn/ui (Radix) | ~5 KB | Dialog, Dropdown, Tooltip |
| Date formatting | date-fns (tree-shaken) | ~4 KB | `formatDistanceToNow`, `format` |
| Virtualization | TanStack Virtual | ~3 KB | DOM virtualization for feed |
| API client | Hono RPC | ~2 KB | Type-safe API calls |
| Client state | Zustand | ~1.2 KB | UI state, upload progress, preferences |
| CSS | Tailwind | 0 KB runtime | Build-time only |
| **TOTAL** | | **~147 KB** | |

Under 150 KB gzipped for a full-featured meme platform with infinite scroll, optimistic updates, forms, icons, and client state. The meme image (500 KB average) is still 3x heavier than the entire application JavaScript.

---

## Consequences

### Positive
- Total client JS under 150 KB — faster than 90% of web apps
- Every library justified by specific need, not popularity
- $0/month infrastructure at launch
- Server-first architecture with Suspense streaming means SEO works out of the box
- TanStack Query + Zustand separation: server state vs client state clearly delineated
- React Hook Form + Zod resolver shares validation schemas with the API — one source of truth
- Optimistic updates on upvotes and comments feel instant despite server roundtrip
- Image processing pipeline produces consistent, optimized output

### Negative
- No real-time features (comments require page refresh to see new ones)
- Tesseract.js OCR is imperfect — some meme text won't extract
- Sharp + Tesseract.js together may push serverless function size limits
- 147 KB is higher than the original 109 KB target — but every addition is justified

### Risks
- Vercel Hobby 10s function timeout constrains upload processing time
- Supabase free tier pauses after inactivity — cold start latency
- TanStack Virtual dynamic height measurement can be finicky with images that load at different times (mitigate: fixed aspect ratio containers with blurhash)
- Google OAuth only means users without Google accounts can't interact
