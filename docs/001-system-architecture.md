# ADR-001: System Architecture

**Status:** Accepted
**Date:** 2026-03-26
**Decision Makers:** @mvula

## Context

Underminer is a curated meme-sharing platform with community interaction. The architecture must support:
- Image uploads with server-side processing (resize, format conversion, EXIF stripping, OCR)
- An admin approval queue for community-submitted memes
- Reddit-style threaded comments with a depth cap
- A single-column infinite-scroll feed with cursor pagination
- Google OAuth for authenticated interactions (comment, upvote, submit)
- Anonymous browsing with zero friction
- SEO-optimized meme pages with OG meta tags for rich social previews
- Budget-friendly infrastructure with zero egress costs on images

Key constraints:
- Budget-first — free tiers wherever possible, zero egress on image delivery
- Server-side everything — no client-side SDK exposure
- Mobile-first — most users will be on phones
- Single developer — architecture must be simple to operate and deploy

### Infrastructure Decisions
- **Database:** Supabase (Postgres only — no auth, no storage, no realtime)
- **ORM:** Drizzle
- **API:** Hono with RPC client, mounted inside Next.js catch-all route
- **Auth:** Better Auth with Google OAuth provider
- **Image Storage:** Cloudflare R2 (zero egress fees)
- **CDN:** Cloudflare (free tier, edge caching)

---

## High-Level System Architecture

```mermaid
graph TB
    subgraph Browser["Browser"]
        UI["Next.js App (React)"]
        RPC["Hono RPC Client"]

        UI --> RPC
    end

    subgraph Vercel["Vercel (Serverless)"]
        HONO["Hono API Server"]
        AUTH["Auth Service<br/>(Better Auth + Google OAuth)"]
        MEMES["Meme Service"]
        COMMENTS["Comment Service"]
        UPLOAD["Upload Pipeline"]
        ADMIN["Admin Service"]

        HONO --> AUTH
        HONO --> MEMES
        HONO --> COMMENTS
        HONO --> UPLOAD
        HONO --> ADMIN
    end

    subgraph Storage["Storage Layer"]
        R2["Cloudflare R2<br/>(Images + Thumbnails)"]
        CDN["Cloudflare CDN<br/>(Edge Cache)"]
    end

    subgraph Data["Data Layer"]
        PG["Supabase<br/>(Postgres Only)"]
    end

    RPC -->|"HTTP/RPC"| HONO
    UPLOAD -->|"S3 API"| R2
    R2 -->|"Edge cached"| CDN
    CDN -->|"Images"| Browser

    AUTH --> PG
    MEMES --> PG
    COMMENTS --> PG
    ADMIN --> PG
```

### Why This Topology

The architecture is intentionally flat — no message queues, no microservices, no separate workers. Everything runs inside Next.js on Vercel. This is the right trade-off for a solo dev on a budget:

| Decision | Reasoning |
|----------|-----------|
| Hono inside Next.js | Single deployment, no CORS, shared env vars. API is still portable if needed later. |
| R2 + Cloudflare CDN | Zero egress = costs scale with storage, not popularity. One viral meme doesn't bankrupt you. |
| Supabase as Postgres only | Managed DB with pooling + dashboard at $0. No vendor coupling beyond the database. |
| No job queue for image processing | Sharp + Tesseract.js run synchronously during upload. At meme-scale file sizes (100KB-5MB), processing takes <3s. A job queue adds complexity for no measurable gain until thousands of concurrent uploads. |
| Server-side upload to R2 | User uploads to our server, server processes and forwards to R2. No presigned URLs, no client-side SDK, no credential exposure. |

---

## Upload Pipeline

The upload pipeline is the most complex server-side flow. Every meme passes through this before reaching R2.

```mermaid
sequenceDiagram
    participant U as User (Browser)
    participant H as Hono API (Vercel)
    participant S as Sharp (Image Processing)
    participant T as Tesseract.js (OCR)
    participant R2 as Cloudflare R2
    participant DB as Supabase (Postgres)

    Note over U,DB: Step 1 — Upload
    U->>H: POST /api/memes/upload (multipart/form-data)
    H->>H: Validate session (must be authenticated)
    H->>H: Validate file (type, size, magic bytes)

    Note over U,DB: Step 2 — Image Processing
    H->>S: Process image
    S->>S: Strip EXIF/GPS metadata
    S->>S: Resize (max 1920px wide, preserve aspect ratio)
    S->>S: Convert to WebP (quality 85)
    S->>S: Generate thumbnail (400px wide, WebP)
    S->>S: Generate blurhash placeholder
    S-->>H: Processed image + thumbnail + blurhash

    Note over U,DB: Step 3 — OCR Text Extraction
    H->>T: Extract text from processed image
    T-->>H: Extracted text (may be empty)

    Note over U,DB: Step 4 — Storage
    H->>R2: PUT original WebP
    H->>R2: PUT thumbnail WebP
    R2-->>H: Storage keys

    Note over U,DB: Step 5 — Database
    H->>DB: INSERT meme record
    Note right of H: status = 'pending' (if regular user)<br/>status = 'approved' (if admin)
    DB-->>H: Meme ID

    H-->>U: 201 Created { id, status }
```

### Image Processing Details

| Step | Tool | Input | Output | Why |
|------|------|-------|--------|-----|
| EXIF strip | Sharp | Raw upload | Clean image | Remove GPS coords, camera info, timestamps. Privacy. |
| Resize | Sharp | Clean image | Max 1920px wide | Consistent display, reduced storage. Most memes are smaller anyway. |
| WebP convert | Sharp | Resized image | WebP quality 85 | 30-50% smaller than JPEG/PNG at equivalent quality. All modern browsers support it. |
| Thumbnail | Sharp | WebP image | 400px wide WebP | Feed cards, OG images, lightweight previews. |
| Blurhash | blurhash (npm) | Thumbnail | 28-char string | Tiny placeholder shown while full image loads. Stored in DB, not R2. |
| OCR | Tesseract.js | WebP image | Extracted text | Alt text for SEO, future search, Google indexing of meme text. |

### File Validation

```mermaid
graph TB
    subgraph Validation["Server-Side Validation"]
        SIZE["File size ≤ 10MB"]
        EXT["Extension: .jpg, .jpeg, .png, .gif, .webp"]
        MAGIC["Magic bytes match declared type<br/>(prevent disguised executables)"]
        DIMS["Dimensions: min 200px, max 4096px"]
    end

    SIZE -->|"fail"| REJECT["400 Bad Request"]
    EXT -->|"fail"| REJECT
    MAGIC -->|"fail"| REJECT
    DIMS -->|"fail"| REJECT
    SIZE -->|"pass"| EXT
    EXT -->|"pass"| MAGIC
    MAGIC -->|"pass"| DIMS
    DIMS -->|"pass"| PROCESS["Proceed to processing"]
```

**Why magic bytes:** A user can rename `malware.exe` to `meme.jpg`. Checking the file extension is not sufficient. The first few bytes of a file (magic bytes) identify its true format:
- JPEG: `FF D8 FF`
- PNG: `89 50 4E 47`
- GIF: `47 49 46 38`
- WebP: `52 49 46 46` ... `57 45 42 50`

---

## Admin Approval Queue

```mermaid
stateDiagram-v2
    [*] --> pending: User submits meme
    [*] --> approved: Admin uploads meme
    pending --> approved: Admin approves
    pending --> rejected: Admin rejects (silent)
    approved --> [*]: Visible in feed
    rejected --> deleted: R2 images purged
    deleted --> [*]
```

### How It Works

| Actor | Action | Result |
|-------|--------|--------|
| Regular user submits | Meme saved with `status: 'pending'` | Not visible in feed. User sees "submitted" confirmation. |
| Admin uploads | Meme saved with `status: 'approved'` | Immediately visible in feed. Admin bypass. |
| Admin approves | `status` updated to `'approved'` | Meme appears in feed. |
| Admin rejects | `status` updated to `'rejected'`, R2 images deleted | Meme silently disappears. No notification to submitter. |

**Why silent rejection:** Notifying users about rejected memes invites arguments, appeals, and abuse. The submitter sees "submitted" and that's it. If it shows up, great. If not, they move on. This is a meme site, not a court.

### Admin Dashboard

The admin dashboard is a protected route (`/admin`) accessible only to the admin user (hardcoded user ID or role flag in DB). It shows:

```
┌─────────────────────────────────────┐
│  PENDING QUEUE (12 memes)           │
│                                     │
│  ┌─────┐  ┌─────┐  ┌─────┐       │
│  │     │  │     │  │     │       │
│  │ img │  │ img │  │ img │       │
│  │     │  │     │  │     │       │
│  │ ✓ ✗ │  │ ✓ ✗ │  │ ✓ ✗ │       │
│  └─────┘  └─────┘  └─────┘       │
│                                     │
│  ┌─────┐  ┌─────┐  ┌─────┐       │
│  │ ... │  │ ... │  │ ... │       │
│  └─────┘  └─────┘  └─────┘       │
└─────────────────────────────────────┘
```

Simple grid of pending memes. Two buttons per meme: approve (checkmark) or reject (X). Keyboard shortcuts: `A` to approve, `R` to reject, arrow keys to navigate. Batch operations for efficiency.

---

## Feed Architecture

```mermaid
sequenceDiagram
    participant B as Browser
    participant SC as Server Component
    participant H as Hono API
    participant DB as Supabase (Postgres)
    participant R2 as Cloudflare R2 (via CDN)

    Note over B,R2: Initial Load (Server-Rendered)
    SC->>DB: SELECT memes WHERE status='approved'<br/>ORDER BY created_at DESC LIMIT 20
    DB-->>SC: 20 memes + metadata + blurhash
    SC-->>B: SSR HTML with initial data as props

    Note over B,R2: Hydration
    B->>B: TanStack Query initializes with SSR data<br/>(no loading state, no refetch)
    B->>B: TanStack Virtual renders ~12 visible cards
    B->>R2: Lazy load images (via CDN)
    R2-->>B: WebP images from edge cache

    Note over B,R2: Infinite Scroll (useInfiniteQuery)
    B->>B: IntersectionObserver triggers fetchNextPage()
    B->>H: GET /api/memes?cursor=abc123&limit=20
    H->>DB: SELECT memes WHERE created_at < cursor<br/>ORDER BY created_at DESC LIMIT 20
    DB-->>H: Next 20 memes
    H-->>B: JSON response with next cursor
    B->>B: TanStack Query appends page to cache<br/>TanStack Virtual renders new visible items
```

### Server Component + TanStack Query Handoff

The initial feed load is **server-rendered** — a Server Component fetches the first page of memes directly from the database (no API call, no client JS). This HTML is sent to the browser with the data embedded.

When the Client Component hydrates, TanStack Query takes over with `initialData` from the server. There is no loading spinner, no flash of empty content, and no duplicate fetch. Subsequent pages are fetched client-side via `useInfiniteQuery` as the user scrolls.

### Cursor Pagination

```mermaid
graph LR
    subgraph Why["Why Cursor Over Offset"]
        OFFSET["Offset Pagination<br/>SELECT ... OFFSET 340<br/>❌ DB scans 340 rows to skip them<br/>❌ Inconsistent if new memes added<br/>❌ Slower as page number grows"]
        CURSOR["Cursor Pagination<br/>SELECT ... WHERE created_at < ?<br/>✅ Index seek, constant time<br/>✅ Consistent even with new inserts<br/>✅ Same speed at page 1 and page 100"]
    end
```

The cursor is the `created_at` timestamp of the last item in the current page. The next page fetches everything older than that timestamp. With an index on `(status, created_at DESC)`, this is an index-only scan regardless of how deep into the feed the user scrolls.

### Virtualized Rendering

```mermaid
graph TB
    subgraph Memory["In-Memory State"]
        BUFFER["Buffer: ~100 memes<br/>(loaded via cursor pagination)"]
    end

    subgraph DOM["DOM (What the Browser Renders)"]
        ABOVE["Spacer div (height of items above viewport)"]
        VISIBLE["~8-12 visible meme cards"]
        BELOW["Spacer div (height of items below viewport)"]
    end

    subgraph User["What the User Sees"]
        FEED["Smooth infinite scroll<br/>No jank, no memory bloat"]
    end

    BUFFER --> DOM
    DOM --> User
```

- **TanStack Virtual** handles the virtualization
- Only ~8-12 meme cards exist in the DOM at any time
- Spacer divs above and below simulate the full scroll height
- As the user scrolls near the end of the buffer, fetch the next page via cursor
- Total memory: ~100 meme metadata objects + ~12 DOM nodes. Constant, regardless of total memes in the database.

---

## Comment System

### Data Model

```mermaid
erDiagram
    MEME ||--o{ COMMENT : has
    USER ||--o{ COMMENT : writes
    COMMENT ||--o{ COMMENT : has_replies

    COMMENT {
        uuid id PK
        uuid meme_id FK
        uuid user_id FK
        uuid parent_id FK "NULL = root comment"
        text content
        int depth "0-3, enforced by API"
        timestamp created_at
        timestamp updated_at
    }
```

### Depth Cap Enforcement

```mermaid
graph TB
    subgraph DepthLogic["Comment Depth Logic (Server-Side)"]
        NEW["New comment arrives"]
        CHECK{"parent_id<br/>provided?"}
        ROOT["depth = 0<br/>(root comment)"]
        LOOKUP["Fetch parent comment"]
        DEPTH_CHECK{"parent.depth<br/>< 3?"}
        CHILD["depth = parent.depth + 1"]
        FLATTEN["depth = 3<br/>parent_id = parent.id<br/>(flattened to max depth)"]

        NEW --> CHECK
        CHECK -->|"no"| ROOT
        CHECK -->|"yes"| LOOKUP
        LOOKUP --> DEPTH_CHECK
        DEPTH_CHECK -->|"yes"| CHILD
        DEPTH_CHECK -->|"no"| FLATTEN
    end
```

| Depth | Visual Indent | Behavior |
|-------|--------------|----------|
| 0 | No indent | Root comment on the meme |
| 1 | 1 level | Reply to root comment |
| 2 | 2 levels | Reply to a reply |
| 3 | 3 levels (max) | All deeper replies flatten here |

**Why depth 3:** Memes are quick-consumption content. Deep threading creates unreadable mobile layouts. At depth 3, replies to the deepest comment simply attach at the same level, keeping the conversation visible without horizontal scrolling on mobile.

**Why enforce server-side:** The client can send any `parent_id`. The server always validates and overrides the depth. A malicious client cannot create depth-100 threads.

### Comment Loading Strategy

Comments are loaded when the user taps a meme card to open the detail view. Not preloaded in the feed (would waste bandwidth for memes the user scrolls past).

```
GET /api/memes/:id/comments
→ Returns flat array, sorted by created_at ASC
→ Client builds tree from parent_id relationships
→ Tree is capped at depth 3 visually
```

---

## Entity Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ SESSION : has
    USER ||--o{ ACCOUNT : has
    USER ||--o{ MEME : submits
    USER ||--o{ COMMENT : writes
    USER ||--o{ UPVOTE : gives
    MEME ||--o{ COMMENT : has
    MEME ||--o{ UPVOTE : receives
    MEME ||--o{ DOWNLOAD : tracks

    USER {
        uuid id PK
        text email UK
        text name
        text image "Google avatar URL"
        enum role "user | admin"
        timestamp created_at
        timestamp updated_at
    }

    SESSION {
        uuid id PK
        uuid user_id FK
        text token UK
        timestamp expires_at
    }

    ACCOUNT {
        uuid id PK
        uuid user_id FK
        text provider "google"
        text provider_account_id
    }

    MEME {
        uuid id PK
        uuid submitted_by FK
        text title "optional"
        text r2_key "R2 object key for full image"
        text r2_thumbnail_key "R2 object key for thumbnail"
        text blurhash "28-char blurhash string"
        text ocr_text "extracted text from OCR"
        int width "original width in px"
        int height "original height in px"
        int upvote_count "denormalized counter"
        int comment_count "denormalized counter"
        int download_count "denormalized counter"
        enum status "pending | approved | rejected"
        timestamp created_at
        timestamp updated_at
    }

    COMMENT {
        uuid id PK
        uuid meme_id FK
        uuid user_id FK
        uuid parent_id FK "NULL = root"
        text content
        int depth "0-3"
        timestamp created_at
        timestamp updated_at
    }

    UPVOTE {
        uuid id PK
        uuid meme_id FK
        uuid user_id FK
        timestamp created_at
    }

    DOWNLOAD {
        uuid id PK
        uuid meme_id FK
        text ip_hash "hashed IP for anonymous download tracking"
        timestamp created_at
    }
```

### Denormalized Counters

`upvote_count`, `comment_count`, and `download_count` are denormalized on the `MEME` table. This avoids `COUNT(*)` queries on every feed item load.

Updated via:
- **Upvote:** `UPDATE meme SET upvote_count = upvote_count + 1` (or -1 on un-upvote)
- **Comment:** `UPDATE meme SET comment_count = comment_count + 1` on insert
- **Download:** `UPDATE meme SET download_count = download_count + 1` on download

**Why not a materialized view:** Overkill. An atomic `+1` on insert is simpler, faster, and correct. Materialized views are for complex aggregations, not simple counters.

---

## Image Delivery

```mermaid
graph LR
    subgraph Request["Browser Requests Image"]
        IMG["<img src='cdn.underminer.app/memes/abc123.webp'>"]
    end

    subgraph CDN["Cloudflare CDN"]
        CACHE_CHECK{"Edge cache<br/>hit?"}
        HIT["Serve from edge<br/>(< 50ms, nearest PoP)"]
        MISS["Fetch from R2 origin"]
        STORE["Cache at edge<br/>Cache-Control: public, max-age=31536000"]
    end

    subgraph R2["Cloudflare R2"]
        ORIGIN["Original WebP file"]
    end

    IMG --> CACHE_CHECK
    CACHE_CHECK -->|"HIT"| HIT
    CACHE_CHECK -->|"MISS"| MISS
    MISS --> ORIGIN
    ORIGIN --> STORE
    STORE --> HIT
```

**Cache-Control: `public, max-age=31536000, immutable`**

Meme images never change after upload. The R2 key includes a content hash — if we ever need to replace an image, it gets a new key. This means:
- First request: CDN fetches from R2 (one-time origin fetch)
- Every subsequent request: served from the nearest Cloudflare edge node
- R2 egress: effectively zero after warmup (CDN absorbs all repeat traffic)

---

## SEO & Social Sharing

```mermaid
graph TB
    subgraph MemePageRoute["/m/abc123 (Next.js SSR)"]
        META["generateMetadata()"]
        OG["og:image → cdn.underminer.app/thumbs/abc123.webp"]
        TITLE["og:title → 'Underminer'"]
        DESC["og:description → OCR text or 'Posted by username · 247 upvotes'"]
        TWITTER["twitter:card → summary_large_image"]
        ALT["img alt → OCR extracted text"]
    end

    subgraph Social["When Shared"]
        DISCORD["Discord embed with meme preview"]
        TWITTER_CARD["Twitter/X card with large image"]
        WHATSAPP["WhatsApp link preview"]
        IMESSAGE["iMessage rich preview"]
    end

    META --> OG
    META --> TITLE
    META --> DESC
    META --> TWITTER

    MemePageRoute --> Social
```

### SEO Strategy

| Element | Implementation |
|---------|---------------|
| Sitemap | Dynamic `sitemap.xml` generated from DB (approved memes only) |
| Structured data | `schema.org/ImageObject` per meme page |
| Alt text | OCR-extracted text from meme (fallback: "Meme posted by {username}") |
| Clean URLs | `/m/{shortId}` — short, shareable, memorable |
| SSR | Full server-side rendering via Next.js — Google sees complete page |
| robots.txt | Allow all crawlers on public pages, block `/admin` |

**The OCR-to-alt-text pipeline is the SEO moat.** Most meme sites serve images with empty alt tags. Google can't read text in images. By extracting meme text via OCR and using it as alt text, every meme becomes searchable by its content. Someone Googling the text of a meme can land on Underminer.

---

## Cost Analysis

| Service | Free Tier | When You Pay |
|---------|-----------|-------------|
| Vercel Hobby | Unlimited deploys, 100GB bandwidth | >100GB bandwidth/month ($20/mo pro) |
| Cloudflare R2 | 10GB storage, 10M reads/month | >10GB storage ($0.015/GB/mo) |
| Cloudflare CDN | Unlimited bandwidth | Never (free forever) |
| Supabase | 500MB DB, 2 projects | >500MB or need always-on ($25/mo pro) |
| Google OAuth | Unlimited | Never |
| **Total** | **$0/month** | ~20K memes before any cost |

**Break-even math:** Average meme after processing = ~500KB. 10GB R2 free tier = ~20,000 memes. At 10 memes/day, that's ~5.5 years of free storage. Viewing is free forever (Cloudflare CDN, zero egress from R2).

---

## Consequences

### Positive
- **$0/month** for the entire stack during growth phase
- Zero egress costs — popularity doesn't increase costs
- Single deployment target (Vercel) — simple to operate
- Server-side processing ensures consistent image quality and security
- OCR pipeline creates SEO moat from day one
- Admin approval queue prevents moderation scaling problems

### Negative
- Synchronous image processing adds 1-3s to upload time (acceptable for meme-sized images)
- Supabase free tier pauses after 1 week of inactivity (cold start on first visit after quiet period)
- No real-time features (comments don't appear live without refresh) — acceptable for v1
- Tesseract.js OCR is imperfect — meme fonts and distorted text may not extract cleanly

### Risks
- Supabase free tier pause could cause first-visit latency spikes (mitigate: cron ping or upgrade to Pro at $25/mo when needed)
- Vercel serverless function timeout (10s on Hobby) could be hit by very large images + OCR (mitigate: validate max file size strictly)
- Sharp and Tesseract.js together may approach Vercel's 50MB function size limit (mitigate: lazy-load Tesseract, monitor bundle size)
- Cloudflare R2 has no built-in image transformation — all processing must happen at upload time
