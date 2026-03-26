# ADR-004: UX Architecture

**Status:** Accepted
**Date:** 2026-03-26
**Decision Makers:** @mvula

## Context

Underminer is a meme platform. The meme is the product. Every UX decision must answer: **does this put the meme front and center, or does it distract from it?**

Design philosophy: **Quiet UI, loud content.** The interface should be invisible. Users see memes, not chrome.

References:
- Unsplash (minimal, content-first, clean cards)
- Reddit mobile (single-column feed, card layout, simple interactions)
- Instagram (image-centric, minimal chrome, interaction bar below content)

---

## CSS Philosophy: No AI Slop

**Decision:** shadcn/ui is used as a structural starting point only. Every component gets heavily restyled with custom CSS. The final product must be visually indistinguishable from shadcn defaults.

**We are senior frontend engineers with deep CSS knowledge.** This means:

- **No default shadcn styling ships to production.** Every shadcn component we import gets its styles rewritten — borders, radii, shadows, spacing, colors, transitions. The Radix primitives underneath (accessibility, focus management, keyboard nav) are the value. The default Tailwind classes are scaffolding to be replaced.
- **Hand-crafted CSS over utility class soup.** When Tailwind gets verbose (15+ classes on a single element), extract to a CSS module or `@apply` block. Readability matters. We know when to use Tailwind and when raw CSS is cleaner.
- **Custom animations and transitions.** No `animate-spin` or `transition-all` defaults. Every animation is intentional — easing curves, durations, and properties are chosen for the specific interaction, not copy-pasted from a template.
- **Pixel-level attention to spacing, alignment, and visual rhythm.** Consistent vertical rhythm between cards. Optically aligned elements (not just mathematically aligned). Whitespace is a design tool, not leftover space.
- **No generic "card with rounded corners and drop shadow" energy.** If it looks like every other shadcn site, it's wrong. The visual language should feel crafted, not generated.

**The test:** Show the site to a frontend engineer. If they say "oh, shadcn" — we failed. If they say "this feels custom" — we succeeded.

---

## Layout: Single Column Feed

**Decision:** Single column, centered, max-width constrained. Mobile-first, desktop adapts.

```
Mobile (<768px)                    Desktop (≥768px)
┌─────────────────┐               ┌───────────────────────────────┐
│ ┌─ Underminer ─┐│               │          ┌───────────┐        │
│ │              ││               │          │           │        │
│ │   [meme]     ││               │          │  [meme]   │        │
│ │              ││               │          │           │        │
│ │ ▲ 247 💬 12 ⬇340││               │          │ ▲ 247 💬 12 ⬇340│        │
│ └──────────────┘│               │          └───────────┘        │
│                 │               │                               │
│ ┌──────────────┐│               │          ┌───────────┐        │
│ │              ││               │          │           │        │
│ │   [meme]     ││               │          │  [meme]   │        │
│ │              ││               │          │           │        │
│ └──────────────┘│               │          └───────────┘        │
└─────────────────┘               └───────────────────────────────┘
```

### Why Single Column Over Masonry Grid

| | Single Column | Masonry Grid |
|--|--------------|-------------|
| Reading direction | Top-to-bottom (natural) | Unpredictable (eye jumps between columns) |
| Comments integration | Natural — comment section appears below each meme | Requires modal/overlay |
| Mobile experience | Native — matches how phones scroll | Tiny thumbnails or horizontal scroll |
| Implementation | Simple — one flex column | Complex — layout calculation, dynamic heights |
| Content focus | One meme at a time | Many memes competing for attention |

**Single column means one meme gets your full attention before you scroll to the next.** This is the right model for memes — they're meant to be consumed one at a time, not browsed as a gallery.

### Dimensions

| Breakpoint | Column Width | Padding |
|-----------|-------------|---------|
| < 640px (mobile) | `100vw - 32px` (16px padding each side) | 16px |
| 640-768px (large mobile) | 560px centered | Auto |
| ≥ 768px (desktop) | 600px centered | Auto |

**Why 600px max on desktop:** Meme images are rarely wider than 600px. A wider column would force images to upscale (blurry) or float in a sea of whitespace. 600px is the sweet spot where images fill the column naturally and text is readable.

---

## The Meme Card

The core UI component. Every meme in the feed is a card.

```
┌─────────────────────────────────┐
│  @username · 2h ago              │  ← 40px header
├─────────────────────────────────┤
│                                 │
│                                 │
│           [meme image]          │  ← max-height: 70vh
│         (blurhash → WebP)       │     object-fit: contain
│                                 │
│                                 │
├─────────────────────────────────┤
│  ▲ 247     💬 12      ⬇ 340    │  ← 44px interaction bar
└─────────────────────────────────┘
           ↕ 16px gap
```

### Card Structure

```mermaid
graph TB
    subgraph Card["Meme Card"]
        HEADER["Header (40px)<br/>Avatar + username + relative time"]
        IMAGE["Image Container<br/>max-height: 70vh<br/>object-fit: contain<br/>background: blurhash → real image"]
        BAR["Interaction Bar (44px)<br/>Upvote | Comments | Download"]
    end

    HEADER --> IMAGE --> BAR
```

### Image Sizing Strategy

The image sizing problem: memes come in every aspect ratio. A vertical meme shouldn't push the interaction bar off-screen. A horizontal meme shouldn't look like a sliver.

```mermaid
graph TB
    subgraph Wide["Wide Meme (16:9)"]
        W["Full width, short height<br/>Fits naturally in card"]
    end

    subgraph Square["Square Meme (1:1)"]
        S["Full width = full height<br/>~375px on mobile = good"]
    end

    subgraph Tall["Tall Meme (9:16)"]
        T["Capped at 70vh<br/>object-fit: contain<br/>Black bars on sides (or white on light bg)"]
    end

    subgraph Extreme["Extremely Tall (1:3+)"]
        E["Capped at 70vh<br/>Tap to expand full size<br/>Shows 'See full image' indicator"]
    end
```

**Implementation:**

```css
.meme-image-container {
  position: relative;
  width: 100%;
  max-height: 70vh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.meme-image {
  max-width: 100%;
  max-height: 70vh;
  object-fit: contain;
}
```

**Why 70vh max:** On a typical mobile screen (~844px), 70vh = ~590px. Combined with the header (40px) and interaction bar (44px), the total card height is ~674px. The user can always see the current meme's interaction bar and the top of the next card — signaling there's more content to scroll to.

### Blurhash Loading

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as CDN

    Note over B: Card enters viewport
    B->>B: Render blurhash placeholder<br/>(28 chars → canvas → colored blur)
    B->>C: Request WebP image (lazy load)
    C-->>B: Image loaded
    B->>B: Fade transition: blurhash → real image (200ms)
```

The blurhash string (stored in Postgres, ~28 characters) generates a tiny colored blur that approximates the image's dominant colors. This shows instantly while the real image loads from CDN. The transition from blur to sharp is a 200ms CSS fade — feels premium, not jarring.

---

## Interaction Bar

```
│  ▲ 247     💬 12      ⬇ 340    │
```

### Upvote Button

```mermaid
graph TB
    subgraph States["Upvote Button States"]
        DEFAULT["▲ 247<br/>color: muted<br/>not upvoted"]
        ACTIVE["▲ 248<br/>color: primary (filled)<br/>upvoted by user"]
        LOADING["▲ 248<br/>optimistic update<br/>API call in flight"]
        AUTH["Not signed in?<br/>→ Google OAuth prompt"]
    end

    DEFAULT -->|"tap"| AUTH
    AUTH -->|"signed in"| LOADING
    LOADING -->|"success"| ACTIVE
    LOADING -->|"fail"| DEFAULT
    ACTIVE -->|"tap again"| DEFAULT
```

- **Upvote only, no downvote.** Keeps the platform positive. A meme you don't like, you scroll past. This is what Instagram and TikTok do.
- **Optimistic update.** Count increments immediately on tap. If the API call fails, it reverts.
- **Auth gate.** Tapping upvote when not signed in triggers the Google OAuth flow. After sign-in, the upvote completes automatically.
- **Tap to toggle.** Tap once to upvote, tap again to un-upvote.

### Comment Count

- Shows total comment count for the meme
- Tapping navigates to `/m/[id]` (meme detail page with comments)
- Not a separate action — it's a link

### Download Button

- Tapping triggers a server-side download: `GET /api/memes/:id/download`
- Server streams the original WebP from R2 with `Content-Disposition: attachment`
- Download count increments (server-side, after stream starts)
- **No watermark.** Clean download.
- Auth NOT required for downloads — anyone can download

---

## Meme Detail Page (`/m/[id]`)

When a user taps a meme card (or the comment count), they navigate to the detail page.

```
┌─────────────────────────────────┐
│  ← Back          Underminer     │  ← 48px nav bar
├─────────────────────────────────┤
│  @username · 2h ago              │
│                                 │
│           [meme image]          │  ← same sizing as feed card
│                                 │
│  ▲ 247     💬 12      ⬇ 340    │
├─────────────────────────────────┤
│  COMMENTS                       │
│                                 │
│  @alice · 1h ago                │  ← depth 0
│  "lmaooo this is perfect"      │
│  [Reply]                        │
│                                 │
│    @bob · 45m ago               │  ← depth 1 (indented)
│    "right?? 😂"                 │
│    [Reply]                      │
│                                 │
│      @charlie · 30m ago         │  ← depth 2
│      "literally me"             │
│      [Reply]                    │
│                                 │
│        @dave · 20m ago          │  ← depth 3 (max, no Reply button)
│        "same"                   │
│                                 │
├─────────────────────────────────┤
│  ┌─────────────────────────┐   │
│  │ Add a comment...        │   │  ← comment input (auth required)
│  └─────────────────────────┘   │
└─────────────────────────────────┘
```

### Comment Threading Visual

```mermaid
graph TB
    subgraph Thread["Comment Thread"]
        C0["Depth 0: root comment<br/>Full width, no indent"]
        C1["Depth 1: reply<br/>24px left padding + 2px left border"]
        C2["Depth 2: reply to reply<br/>48px left padding + 2px left border"]
        C3["Depth 3: max depth<br/>72px left padding + 2px left border<br/>No 'Reply' button (cap reached)"]

        C0 --> C1 --> C2 --> C3
    end
```

**Indentation:** 24px per depth level. At depth 3, total indent = 72px. On a 375px mobile screen with 32px padding, that leaves 271px for text — enough for comfortable reading.

**Reply button:** Shown on depths 0-2 only. At depth 3, the Reply button disappears. Users at depth 3 can't create deeper threads — they naturally reply at the same level (the API flattens to depth 3).

### Comment Input

```mermaid
graph TB
    subgraph CommentInput["Comment Input States"]
        ANON["Not signed in:<br/>'Sign in with Google to comment'<br/>→ Google OAuth trigger"]
        AUTH["Signed in:<br/>Text input + Submit button<br/>Placeholder: 'Add a comment...'"]
        REPLYING["Replying to @username:<br/>Text input + Submit + Cancel<br/>Highlighted parent comment"]
    end
```

- Fixed at the bottom of the page (sticky on mobile)
- Tapping "Reply" on a comment scrolls the input into view and sets the `parent_id`
- Submit is disabled when empty
- After submit: optimistic insert at the correct position in the tree

---

## Navigation

### Header (Mobile + Desktop)

```
┌─────────────────────────────────┐
│  Underminer          [Sign In]  │  ← 48px, sticky
└─────────────────────────────────┘
```

- **Logo/name:** "Underminer" on the left. Tapping returns to the feed.
- **Auth button:** "Sign In" (if anonymous) or avatar dropdown (if signed in)
- **No hamburger menu.** There's nothing to put in it. The site has one page: the feed. Detail pages have a back button.
- **No sidebar.** Single column = no need.

**When signed in, the avatar dropdown shows:**
- Username + email
- "Submit a Meme" link
- "Sign Out"
- If admin: "Admin Dashboard" link

### URL Structure

| URL | Page | Auth |
|-----|------|------|
| `/` | Feed (home) | None |
| `/m/[id]` | Meme detail + comments | None to view, auth to comment/upvote |
| `/submit` | Upload form | Required |
| `/admin` | Approval queue | Admin only |

Four routes. That's the entire app.

---

## Typography

```mermaid
graph TB
    subgraph TypeScale["Type Scale"]
        T1["Site name: 18px semibold<br/>Inter or system font"]
        T2["Username: 14px medium"]
        T3["Comment text: 14px regular"]
        T4["Meme metadata: 12px regular, muted"]
        T5["Interaction counts: 14px medium, tabular-nums"]
        T6["Time ago: 12px regular, muted"]
    end
```

- **Font:** System font stack (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`). Zero font loading cost. Every user's device has good system fonts.
- **Why not Inter or a custom font:** A meme site doesn't need typographic personality. System fonts are invisible — which is exactly what we want. The meme is the content, not the typeface.
- **`tabular-nums`:** On all numeric displays (upvote counts, comment counts, download counts). Numbers should not shift layout when they change from "99" to "100".

---

## Color & Theme

**Decision:** Light mode only. Clean white background.

**Why no dark mode (yet):**
- Dark mode doubles the CSS surface area and testing matrix
- Memes are created on white backgrounds more often than dark — white mode is the natural viewing context
- Add dark mode later when the product is stable and users request it

**Color palette:**

| Token | Value | Usage |
|-------|-------|-------|
| `--background` | `#ffffff` | Page background |
| `--foreground` | `#111111` | Primary text |
| `--muted` | `#f5f5f5` | Card backgrounds, hover states |
| `--muted-foreground` | `#737373` | Secondary text, timestamps |
| `--primary` | `#111111` | Buttons, active upvote |
| `--border` | `#e5e5e5` | Card borders, dividers |
| `--upvote-active` | `#ff4500` | Upvoted state (Reddit orange — familiar) |

**Why Reddit orange for upvote:** Muscle memory. Every meme user knows what an orange upvote arrow means. Don't reinvent this.

---

## Responsive Behavior

```mermaid
graph TB
    subgraph Breakpoints["Responsive Strategy"]
        MOBILE["< 640px<br/>Full-width cards<br/>16px side padding<br/>Image: max 70vh"]
        TABLET["640-768px<br/>560px centered column<br/>Auto side margins"]
        DESKTOP["≥ 768px<br/>600px centered column<br/>Lots of whitespace<br/>Intentionally constrained"]
    end

    MOBILE --> TABLET --> DESKTOP
```

**Desktop is intentionally sparse.** A 600px column on a 1440px screen means 840px of whitespace. This is not a bug — it's the design. The constraint focuses attention on the meme. This is what Unsplash, Medium, and Instagram do on desktop.

---

## Sorting (Future)

```
┌─────────────────────────────────┐
│  Underminer          [Sign In]  │
│                                 │
│  [New] [Hot] [Top ▾]           │  ← 36px sort strip (future)
├─────────────────────────────────┤
│  feed...                        │
```

**Not in v1.** The feed starts chronological (newest first). Admin approval already guarantees quality, so algorithmic sorting isn't needed until volume justifies it.

When added:
- **New:** `ORDER BY created_at DESC` (default, current behavior)
- **Hot:** Upvotes weighted by recency (Reddit hot algorithm)
- **Top:** Most upvotes, filterable by time range (Today / Week / Month / All)

The sort toggle is a subtle 36px strip below the header. Three text buttons. No dropdowns, no icons. Quiet.

---

## Performance Targets

| Metric | Target | How |
|--------|--------|-----|
| LCP | < 1.5s | SSR feed + blurhash placeholders (first meme visible before image loads) |
| FID/INP | < 100ms | Minimal client JS (~109 KB). Upvote is a single fetch call. |
| CLS | 0 | Fixed-dimension image containers (aspect ratio from DB). Blurhash fills exact space. |
| Feed scroll | 60fps | TanStack Virtual — DOM stays at ~12 nodes |
| Image load | < 500ms | Cloudflare CDN edge cache + WebP compression |

**CLS zero strategy:** Each meme card knows its image dimensions (width/height stored in Postgres at upload time). The image container is pre-sized to the correct aspect ratio using `aspect-ratio: width/height`. No layout shift when the image loads.

---

## Consequences

### Positive
- The meme is always the focal point — no UI chrome competes with it
- Mobile experience is native-feeling — single column, smooth scroll, simple interactions
- Desktop experience is intentionally restrained — not trying to fill the screen
- Four routes = four pages. The entire app is learnable in 30 seconds
- System fonts = zero font loading, instant text rendering
- Blurhash + aspect-ratio containers = zero layout shift

### Negative
- Light mode only limits appeal for dark-mode-preference users (majority of meme consumers)
- 600px max-width wastes space on ultra-wide monitors
- No in-page comment preview (must navigate to detail page to see comments)
- Single column is less efficient for browsing/discovering memes vs. a grid layout

### Risks
- 70vh image cap may feel restrictive for very tall memes (mitigate: "See full image" tap-to-expand)
- System fonts look different across OS/browser combinations (mitigate: the differences are subtle and acceptable)
- No dark mode will get user complaints (mitigate: ship it in v2, CSS custom properties make it a theme toggle away)
