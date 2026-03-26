# ADR-006: Performance Philosophy

**Status:** Accepted
**Date:** 2026-03-26
**Decision Makers:** @mvula

## Context

This document exists because of a real lesson. The Owl project (same team) defined 6 performance principles in ADR-005, then violated most of them during implementation. Almost every component became `'use client'`, zero Suspense boundaries shipped, no bundle analysis was ever run, and a Stage 7.5 remediation was needed to fix the debt.

**Underminer will not repeat this.** Performance rules are enforced from the first line of code, not retrofitted after 7 stages of drift.

---

## The Lesson From Owl

| What Owl Planned | What Actually Happened | What We Do Differently |
|-----------------|----------------------|----------------------|
| Server Components by default | Almost everything was `'use client'` | Every component file starts without `'use client'`. Adding it requires justification. |
| Suspense streaming | Zero Suspense boundaries shipped | Suspense boundaries are defined in ADR-001 per route. They ship in Stage 1 with the layout. |
| Bundle budget <250 KB | Never measured | `bun run analyze` runs before every stage merge. Budget is a CI gate. |
| Hot path bypasses React | Most components re-rendered through React | Not applicable (no real-time data), but upvote/comment optimistic updates use TanStack Query, not re-renders. |
| Measure, don't assume | No Lighthouse, no Web Vitals monitoring | Vercel Analytics in root layout from Stage 1. Lighthouse before every stage close. |

---

## Core Principles

### 1. Server Components Are the Default. No Exceptions.

Every component is a Server Component until it physically cannot be. The question is never "should this be a Server Component?" — it's "does this specific component need `useState`, `useEffect`, event handlers, or browser APIs?"

**The boundary rule:** `'use client'` goes on the **leaf**, never the parent. If a page needs one interactive button, the button gets the directive — not the page.

```mermaid
graph TB
    subgraph Correct["✅ Correct: Client Islands"]
        PAGE_S["page.tsx<br/>(Server Component)"]
        CARD_S["MemeCard<br/>(Server Component)"]
        BTN_C["UpvoteButton<br/>('use client')"]
        INPUT_C["CommentInput<br/>('use client')"]
        SCROLL_C["ScrollTrigger<br/>('use client')"]

        PAGE_S --> CARD_S
        CARD_S --> BTN_C
        PAGE_S --> INPUT_C
        PAGE_S --> SCROLL_C
    end

    subgraph Wrong["❌ Wrong: Client Cascade"]
        PAGE_C["page.tsx<br/>('use client')"]
        CARD_C["MemeCard<br/>(forced client)"]
        BTN_CC["UpvoteButton<br/>(forced client)"]
        STATIC["StaticText<br/>(forced client — why?)"]

        PAGE_C --> CARD_C
        CARD_C --> BTN_CC
        CARD_C --> STATIC
    end
```

**The Underminer component map:**

| Component | Type | Why |
|-----------|------|-----|
| Feed page (`page.tsx`) | Server | Fetches initial memes from DB, renders HTML |
| Meme card | Server | Receives data as props, displays image + metadata |
| Interaction bar (counts display) | Server | Static numbers from props — no JS needed to show "247 upvotes" |
| Upvote button | **Client** | `onClick` handler, optimistic state via `useMutation` |
| Comment thread (display) | Server | Renders tree of comments as HTML |
| Comment input | **Client** | Form input, `useForm`, submit handler |
| Scroll trigger (infinite scroll) | **Client** | IntersectionObserver, `fetchNextPage` |
| Meme feed (virtualized list) | **Client** | TanStack Virtual + `useInfiniteQuery` |
| Upload form | **Client** | File input, drag-and-drop, preview state |
| Admin approval grid | Server | Fetches pending memes, renders grid |
| Admin approve/reject buttons | **Client** | `onClick`, `useMutation` |
| Header / nav | Server | Static markup, logo, links |
| Sign-in button | **Client** | OAuth trigger |
| User menu dropdown | **Client** | Radix Dropdown, open/close state |
| Meme image with blurhash | Server | `next/image` with blur placeholder — zero JS |
| Time ago display | Server | `formatDistanceToNow()` runs on the server, ships as text |
| Download button | **Client** | `onClick` triggers download |

**Count: 10 Server Components, 8 Client Components.** Over half the UI ships zero JavaScript.

---

### 2. Suspense Boundaries Are Architecture, Not Afterthoughts

Suspense boundaries are defined at design time, not sprinkled in during debugging. Every route has a streaming plan.

```mermaid
graph TB
    subgraph FeedRoute["/ (Feed Route)"]
        SHELL["Layout Shell<br/>(Server, instant)<br/>Header + nav"]
        FEED["<Suspense fallback={FeedSkeleton}><br/>MemeFeed (client, streams)"]

        SHELL --> FEED
    end

    subgraph DetailRoute["/m/[id] (Meme Detail)"]
        SHELL2["Layout Shell<br/>(Server, instant)"]
        MEME["MemeView<br/>(Server, fast — single DB query)"]
        COMMENTS["<Suspense fallback={CommentsSkeleton}><br/>Comments (Server, streams)"]
        INPUT["CommentInput<br/>(Client, hydrates)"]

        SHELL2 --> MEME
        MEME --> COMMENTS
        MEME --> INPUT
    end

    subgraph AdminRoute["/admin (Admin Queue)"]
        SHELL3["Layout Shell<br/>(Server, instant)"]
        QUEUE["<Suspense fallback={QueueSkeleton}><br/>ApprovalQueue (Server, streams)"]

        SHELL3 --> QUEUE
    end
```

**What the user sees on each route:**

| Route | Instant (SSR shell) | Streams in (<500ms) | Hydrates (interactive) |
|-------|--------------------|--------------------|----------------------|
| `/` (feed) | Header, nav, feed skeleton cards | First 20 meme cards with blurhash | Upvote buttons, scroll trigger, virtualized list |
| `/m/[id]` | Header, nav, meme image + metadata | Comment thread | Comment input, upvote button, download button |
| `/submit` | Header, nav, upload form shell | Nothing (form is client-only) | File input, drag-and-drop, preview |
| `/admin` | Header, nav, queue skeleton grid | Pending meme thumbnails | Approve/reject buttons |

**The anti-pattern Owl fell into:** No Suspense boundaries → user sees blank page until ALL data loads. Underminer ships Suspense boundaries in Stage 1 with the layout — they exist before any data fetching code.

---

### 3. The Bundle Budget Is a Hard Gate

**Target: ≤160 KB gzipped total client JavaScript.**

This is not aspirational — it's a CI-enforced gate. A stage that exceeds the budget does not merge.

```mermaid
graph LR
    subgraph Budget["Bundle Budget (160 KB gz)"]
        USED["Currently allocated:<br/>~147 KB"]
        REMAINING["Headroom: ~13 KB"]
    end
```

**Measurement cadence:**
- `bun run analyze` (via `@next/bundle-analyzer`) before every stage merge
- If a new dependency pushes past 160 KB, something else must shrink or the dependency is rejected
- Bundle size is tracked in each stage's PR description

**What this prevents:** The slow creep of "just one more library" that turns a 150 KB app into a 400 KB app. Every KB must justify itself against the budget.

---

### 4. Images Are the Performance Problem, Not JS

On a meme platform, the heaviest payload is always images. A single meme (500 KB WebP) outweighs the entire application JavaScript (147 KB). Image performance IS application performance.

**The image performance stack:**

| Technique | Impact | Implementation |
|-----------|--------|---------------|
| WebP conversion at upload | 30-50% smaller than JPEG/PNG | Sharp quality 85 |
| Blurhash placeholders | Eliminates CLS, perceived instant load | 28-char string in DB → canvas decode |
| `next/image` with `sizes` | Responsive, serves correct resolution per viewport | `sizes="(max-width: 768px) 100vw, 600px"` |
| Aspect ratio containers | Zero CLS — container pre-sized from DB dimensions | `aspect-ratio: ${width}/${height}` |
| Lazy loading | Only load images in/near viewport | `loading="lazy"` (native) + TanStack Virtual |
| CDN edge caching | <50ms delivery from nearest PoP | Cloudflare CDN, `Cache-Control: immutable` |
| Thumbnail for OG/previews | 400px wide WebP for social embeds | Generated at upload time, stored in R2 |

**CLS zero guarantee:** Every meme card's image container is pre-sized using the image's width and height (stored in Postgres at upload time). The blurhash fills this exact space. When the real image loads, it replaces the blurhash with zero layout shift. This is verified by the CLS = 0 performance gate.

---

### 5. Measure From Day One

Not after 7 stages. Not "when we have time." From the first deployment.

**Stage 1 ships with:**
- `@vercel/analytics` in root layout — Web Vitals (LCP, INP, CLS) per route, in production
- `@next/bundle-analyzer` installed — `bun run analyze` script ready
- Health endpoint (`/api/health`) — DB and R2 connectivity check

**Before every stage merge (manual checklist):**
- [ ] `bun run analyze` — bundle under 160 KB gz
- [ ] Lighthouse audit — LCP ≤ 1.5s, INP ≤ 100ms, CLS = 0
- [ ] No `console.error` in browser
- [ ] No hydration mismatch warnings
- [ ] No unnecessary `'use client'` directives (review every client component — does it NEED to be client?)

**Performance gates (non-negotiable):**

| Metric | Gate | Why |
|--------|------|-----|
| LCP | ≤ 1.5s | First meme visible in under 1.5s. SSR + blurhash makes this achievable. |
| INP | ≤ 100ms | Upvote tap feels instant. Optimistic updates via TanStack Query. |
| CLS | = 0.0 | Aspect ratio containers + blurhash = no layout shift, ever. |
| Bundle | ≤ 160 KB gz | Hard gate. No exceptions. |
| Image load | ≤ 500ms | CDN edge cache + WebP. First-time load may be slower (origin fetch). |

---

### 6. CSS Over JS For Visual Effects

No Framer Motion. No animation libraries. CSS handles all visual effects:

| Effect | Implementation | JS Cost |
|--------|---------------|---------|
| Upvote button press feedback | CSS `transform: scale(0.95)` + `transition: 75ms` | 0 KB |
| Card hover state | CSS `transition: box-shadow 120ms ease` | 0 KB |
| Dialog enter/exit | Radix animation hooks + CSS `@keyframes` | 0 KB (already in Radix) |
| Blurhash → image fade | CSS `transition: opacity 200ms ease` | 0 KB |
| Skeleton pulse | CSS `@keyframes pulse` (Tailwind `animate-pulse`) | 0 KB |
| Upload progress | CSS `width` transition on a bar | 0 KB |
| Comment thread indent | CSS `padding-left` per depth level | 0 KB |

**When to reach for JS animation:** Never, for this project. If we ever need coordinated layout animations with shared element transitions, we reconsider. For a meme feed with cards and dialogs, CSS is sufficient.

---

### 7. No Performance Debt

This is the meta-principle. Owl accumulated performance debt across 7 stages and needed a remediation sprint. Underminer prevents this by making performance a first-class concern in every stage:

- **Stage 1:** Suspense boundaries in layout, Vercel Analytics, bundle analyzer installed
- **Stage 2:** Feed virtualized from the start, not retrofitted
- **Stage 3:** Image processing pipeline optimized at upload time, not at request time
- **Stage 4:** Comments render as Server Components, only input is client
- **Stage 5:** Admin dashboard is mostly Server Components with client action buttons
- **Stage 6:** SEO/metadata is inherently server-side — no performance cost

**The enforcement mechanism:** Every stage's Definition of Done includes the performance checklist. A stage that ships a performance regression is not done.

---

## Consequences

### Positive
- Performance is baked in from Stage 1, not bolted on later
- Server Component defaults mean most of the UI ships zero JS
- Suspense boundaries provide instant perceived load times
- Bundle budget prevents dependency creep
- Image optimization pipeline handles the actual heavy payload (images, not JS)
- Measurement from day one catches regressions early

### Negative
- Stricter development discipline — every `'use client'` requires justification
- Pre-merge performance checklist adds ~5 minutes per stage close
- 160 KB budget may feel tight if future features require heavy client-side libraries

### Risks
- Developer discipline fatigue — the temptation to `'use client'` everything increases under deadline pressure. Mitigation: the component map in this doc is the reference. If a component isn't listed as Client, it's Server.
- Lighthouse scores vary by network conditions and machine — flaky gates. Mitigation: run 3 times, take the median.
- Bundle budget doesn't account for route-level code splitting — total may be under budget but a single route could be heavy. Mitigation: per-route analysis when routes exceed 5.
