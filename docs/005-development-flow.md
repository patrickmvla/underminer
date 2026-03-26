# ADR-005: Development Flow

**Status:** Accepted
**Date:** 2026-03-26
**Decision Makers:** @mvula

## Context

Underminer is built by a solo developer, deployed to Vercel from a single repository. The development flow must:

1. Prevent broken code from reaching production
2. Not slow down a solo dev with team-scale ceremony
3. Produce a clean, auditable git history
4. Handle database migrations safely
5. Be operable at $0/month

---

## Branching: Stage Branches + Squash Merge

**Decision:** One branch per stage. Squash merge to `main` when complete. `main` is always production-ready.

```mermaid
graph LR
    subgraph History["Git History on main"]
        S1["Stage 1: scaffold + auth + db"]
        S2["Stage 2: feed + meme cards"]
        S3["Stage 3: upload pipeline"]
        S4["Stage 4: comments + upvotes"]
        S5["Stage 5: admin + approval queue"]
        S6["Stage 6: SEO + social sharing"]
        S1 --> S2 --> S3 --> S4 --> S5 --> S6
    end
```

### How It Works

```
1. git checkout -b stage/1-scaffold        ← branch from main
2. Commit freely (WIP, "fix typo", all fine)
3. Push → Vercel auto-creates preview URL
4. Test on preview URL
5. When stage is done → gh pr create
6. CI passes (typecheck, lint, build)
7. Squash merge → one clean commit on main
8. Delete stage branch
9. git checkout -b stage/2-feed            ← branch from updated main
```

### Why Squash Merge

The 25 WIP commits in `stage/3-upload` collapse into one commit on `main`:

```
Stage 3: upload pipeline — Sharp processing, OCR, R2 storage

- Server-side image processing: resize, EXIF strip, WebP convert, blurhash
- Tesseract.js OCR text extraction stored in Postgres
- R2 upload via S3 API, CDN delivery
- File validation: type, size, magic bytes, dimensions
- Upload form with drag-and-drop preview
```

`main` reads like a structured narrative of the product's evolution.

---

## Staged Implementation Plan

```mermaid
gantt
    title Underminer — Staged Delivery
    dateFormat X
    axisFormat Stage %s

    section Foundation
    Scaffold + Auth + DB              :s1, 1, 2
    section Feed
    Feed + Meme Cards + Pagination    :s2, 2, 3
    section Upload
    Upload Pipeline + R2 + Processing :s3, 3, 4
    section Interaction
    Comments + Upvotes + Downloads    :s4, 4, 5
    section Admin
    Admin Dashboard + Approval Queue  :s5, 5, 6
    section SEO
    OG Tags + Sitemap + OCR Alt Text  :s6, 6, 7
```

| Stage | Feature | Key Deliverables |
|-------|---------|-----------------|
| **1** | Scaffold + Auth + DB | Next.js + Hono mounted, Better Auth (Google OAuth), Drizzle schema + Supabase Postgres, base layout, health endpoint |
| **2** | Feed + Meme Cards | Cursor-paginated feed, virtualized scroll (TanStack Virtual), meme cards with blurhash, image delivery via R2 + CDN. Seed with test data. |
| **3** | Upload Pipeline | Server-side processing (Sharp: resize, EXIF strip, WebP, blurhash), Tesseract.js OCR, R2 upload, file validation, upload form with preview |
| **4** | Comments + Upvotes + Downloads | Threaded comments (depth 3 cap), upvote toggle (optimistic), download endpoint (R2 stream), denormalized counters |
| **5** | Admin Dashboard + Approval Queue | Protected `/admin` route, pending meme grid, approve/reject actions, admin upload bypass, R2 cleanup on reject |
| **6** | SEO + Social Sharing | `generateMetadata` per meme, OG tags, `twitter:card`, dynamic `sitemap.xml`, structured data, OCR text as alt text, `robots.txt` |

---

## Commits: Conventional Commits

**Decision:** Conventional Commits with scoped types.

### Format

```
<type>(<scope>): <description>

[optional body]
```

### Types

| Type | When | Example |
|------|------|---------|
| `feat` | New user-visible behavior | `feat(feed): add cursor pagination with infinite scroll` |
| `fix` | Corrects broken behavior | `fix(upload): handle EXIF rotation before resize` |
| `refactor` | Code restructure, no behavior change | `refactor(db): extract reusable query helper` |
| `perf` | Performance improvement | `perf(feed): add DB index on (status, created_at)` |
| `docs` | Documentation only | `docs: add ADR-001 system architecture` |
| `test` | Tests | `test(comments): verify depth cap enforcement` |
| `chore` | Maintenance, deps | `chore(deps): update drizzle-orm` |

### Scopes

```
feed, upload, comments, admin, auth, db, ui, seo, infra
```

---

## CI/CD Pipeline

### GitHub Actions Workflow

```mermaid
graph TB
    subgraph Trigger["On: push to any branch / PR to main"]
        CHECK["Typecheck<br/>tsc --noEmit"]
        LINT["Lint<br/>eslint"]
        BUILD["Build Next.js<br/>next build"]
    end

    subgraph OnMain["On: push to main only"]
        MIGRATE["Run DB migrations<br/>drizzle-kit migrate"]
        VERCEL["Vercel auto-deploys<br/>(git integration)"]
    end

    CHECK --> OnMain
    LINT --> OnMain
    BUILD --> OnMain
    MIGRATE --> VERCEL
```

### Deploy Order

```
1. CI checks pass (typecheck, lint, build)
2. Database migrations run (if schema changed)
3. Vercel auto-deploys (triggered by push to main)
```

**Migrations before deploy.** The new code may depend on new columns/tables. Always migrate before the code goes live.

### Pipeline Speed Target

Under 2 minutes.

```
tsc --noEmit:     ~15s
eslint:           ~10s
next build:       ~45s (cached)
─────────────────────
Total (parallel):  ~60s
```

---

## Database Migrations

**Migrations are additive-only.** Never drop columns in the same deploy that adds them.

```
bun run db:generate    ← Drizzle generates SQL from schema changes
bun run db:migrate     ← Apply to database
```

**Two-phase for destructive changes:**
1. Add new column, copy data, deploy code that reads both
2. Next deploy: drop old column

This prevents downtime when the new code deploys before the migration runs (or vice versa).

---

## Testing Strategy

### What Gets Tests (Prioritized)

```mermaid
graph TB
    subgraph Tier1["Tier 1 — Critical (write before shipping)"]
        DEPTH["Comment depth cap enforcement"]
        UPLOAD_VAL["Upload file validation (magic bytes)"]
        AUTH_MW["Auth middleware (reject unauth)"]
        ADMIN_MW["Admin middleware (reject non-admin)"]
        CURSOR["Cursor pagination correctness"]
    end

    subgraph Tier2["Tier 2 — Important (write alongside)"]
        OCR["OCR text extraction"]
        SHARP["Image processing pipeline"]
        COUNTERS["Denormalized counter updates"]
        UPVOTE["Upvote toggle idempotency"]
    end

    subgraph Never["Never Test"]
        SHADCN["shadcn wrappers"]
        LAYOUT["Pure layout components"]
        CSS["CSS styling"]
    end
```

### The Rule

**If a bug would show the wrong meme, break auth, bypass admin, or corrupt data → it gets a test. If it would misalign a card → skip it.**

### Tests Per Stage

| Stage | Tests |
|-------|-------|
| 1 | Auth middleware (require auth, reject unauth), admin middleware |
| 2 | Cursor pagination (boundary conditions, empty results, sort order) |
| 3 | File validation (magic bytes, size limits, dimensions), image processing pipeline |
| 4 | Comment depth enforcement (depth 0-3, flatten at max), upvote toggle, counter updates |
| 5 | Admin approval flow (approve/reject/cleanup), permission checks |
| 6 | `generateMetadata` output (OG tags correct for each meme) |

### Target: 30-40 unit/integration tests

Enough to catch regressions in critical paths. Not enough to slow down development.

---

## Code Quality

### TypeScript Config

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true
  }
}
```

`noUncheckedIndexedAccess` is the highest-value addition: `array[0]` becomes `T | undefined`. Catches a class of runtime errors in comment tree building and cursor pagination.

### ESLint

```
next/core-web-vitals + next/typescript
@typescript-eslint/no-floating-promises    ← unawaited promises silently fail
@typescript-eslint/no-explicit-any         ← any destroys Hono RPC type inference
```

### Pre-commit Hooks: lefthook

```yaml
# lefthook.yml
pre-commit:
  parallel: true
  commands:
    lint:
      glob: "*.{ts,tsx}"
      run: bunx eslint --fix {staged_files}
      stage_fixed: true

pre-push:
  commands:
    typecheck:
      run: bun run typecheck
```

---

## Environment Variables

```
Production (Vercel):
  DATABASE_URL             → Supabase production connection string
  BETTER_AUTH_SECRET       → 32+ char random (unique to prod)
  GOOGLE_CLIENT_ID         → Google OAuth client ID
  GOOGLE_CLIENT_SECRET     → Google OAuth client secret
  R2_ACCOUNT_ID            → Cloudflare account ID
  R2_ACCESS_KEY_ID         → R2 API key ID
  R2_SECRET_ACCESS_KEY     → R2 API secret
  R2_BUCKET_NAME           → Bucket name
  R2_PUBLIC_URL            → CDN URL for serving images

Local:
  .env.local               → Local values, never committed
```

---

## Monitoring (Free Tier)

| Service | Cost | Purpose |
|---------|------|---------|
| **Vercel Analytics** | $0 | Web Vitals per route |
| **Sentry** (free tier) | $0 | Error tracking, 5K errors/month |
| **UptimeRobot** (free tier) | $0 | Health check, email alerts |

### Health Endpoint

`GET /api/health` → `200 { status: "ok", db: "connected" }`

Checks:
- Postgres connection (simple `SELECT 1`)
- R2 reachability (HEAD request to a known key)

---

## Definition of Done (Per Stage)

```
AUTOMATED (must pass in CI)
├── tsc --noEmit exits 0
├── eslint exits 0
├── next build succeeds
└── All tests pass

MANUAL (before closing the stage)
├── Production deploy to Vercel succeeded
├── Smoke test on production URL
├── No console.error in browser
├── No hydration mismatch warnings
├── All new env vars documented in .env.example
└── Scope statement: "This stage ships X. It does NOT ship Y."
```

### Performance Gates

| Metric | Gate | Tool |
|--------|------|------|
| LCP | ≤ 1.5s | Lighthouse |
| INP | ≤ 100ms | Lighthouse |
| CLS | = 0.0 | Lighthouse |
| Bundle total | ≤ 160 KB gz | `@next/bundle-analyzer` |

---

## Total Infrastructure Cost

| Service | Free Tier |
|---------|-----------|
| Vercel Hobby | $0 |
| Supabase (×2 projects) | $0 |
| Cloudflare R2 | $0 (under 10GB) |
| Cloudflare CDN | $0 |
| Sentry | $0 |
| UptimeRobot | $0 |
| GitHub Actions | $0 |
| Google OAuth | $0 |
| **Total** | **$0/month** |

---

## Consequences

### Positive
- Clean git history: one squash commit per stage on `main`
- Free staging via Vercel preview deployments
- CI catches type errors and build failures before production
- Additive-only migrations prevent database disasters
- $0/month total infrastructure
- 6 stages is achievable for a solo dev — each stage ships a working increment

### Negative
- Squash merge loses granular commit history on `main`
- No E2E tests in CI (manual smoke tests instead)
- Supabase free tier pauses after inactivity — requires cron ping or manual wake

### Risks
- GitHub Actions free tier (2K min/month) could be hit with frequent pushes
- Sentry free tier (5K errors/month) may be exceeded on a viral day
- 6 stages is optimistic — scope creep within stages is the real risk. Mitigate: strict scope statements per stage.
