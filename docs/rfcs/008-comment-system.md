# RFC-008: Comment System — Implementation Design

**Status:** Implemented
**Date:** 2026-04-05
**Author:** @mvula
**ADR:** [008-comment-system](../adrs/008-comment-system.md)

---

## Schema

```
comments
├── id           uuid PK (defaultRandom)
├── meme_id      uuid FK → memes.id (CASCADE)
├── user_id      text FK → users.id (CASCADE)
├── parent_id    uuid FK → comments.id (SET NULL)
├── content      text (1–500 chars, Zod-validated)
├── depth        integer (0 = root, max 7)
├── deleted_at   timestamptz (null = active)
├── created_at   timestamptz
└── updated_at   timestamptz
```

Self-referential FK uses Drizzle's `AnyPgColumn` thunk to break the circular type reference:

```ts
parentId: uuid('parent_id').references((): AnyPgColumn => comments.id, { onDelete: 'set null' })
```

**Key file:** `src/server/db/schema.ts`

---

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/memes/:memeId/comments` | None | Flat array sorted by `created_at ASC` with user info |
| `POST` | `/api/memes/:memeId/comments` | Required | Create comment (`{ content, parentId? }`) |
| `DELETE` | `/api/memes/:memeId/comments/:commentId` | Required | Soft delete (owner only) |

All params Zod-validated as UUIDs. POST body validated: `content` 1–500 chars, `parentId` nullable UUID.

**Key file:** `src/server/api/routes/comments.ts`

---

## Comment Creation Flow

```
Client POST { content, parentId }
  │
  ▼
Auth check (Better Auth session)
  │
  ▼
db.transaction(async (tx) => {
  │
  ├─ If parentId provided:
  │    ├─ Fetch parent comment (tx.query)
  │    ├─ Validate parent exists → COMMENT_NOT_FOUND (404)
  │    ├─ Validate parent.memeId === memeId → CROSS_MEME_REPLY (400)
  │    └─ Compute depth:
  │         parent.depth >= 7 → depth = 7, parentId = parent.id
  │         parent.depth < 7  → depth = parent.depth + 1
  │
  ├─ INSERT comment → returning()
  │
  └─ UPDATE memes SET comment_count = comment_count + 1
})
```

Both writes are atomic. If either fails, both roll back. The parent lookup happens inside the transaction so the parent can't be deleted between lookup and insert.

**Key file:** `src/features/comments/services/comment-service.ts`

---

## Depth Flattening

At max depth (7), the server caps the `depth` value but keeps `parentId` pointing at the direct parent:

```
depth = MAX_DEPTH           // cap the value
resolvedParentId = parent.id  // keep the actual parent
```

NOT: `resolvedParentId = parent.parentId` (re-parenting to grandparent breaks conversational context).

The Reply button is hidden at depth 7 in the UI, but the server enforces the cap regardless.

---

## Soft Delete

`deleteComment` validates ownership (`comment.userId === userId`), then sets `deleted_at = NOW()`. Idempotent — already-deleted comments return early.

Deleted comments stay in API responses. The UI renders them as:

```
[?]  [deleted]
     this comment was deleted
```

No username, no timestamp, no action bar. Thread lines and children render normally — the tree topology is preserved.

---

## Client-Side Tree Build

### Algorithm: O(n) Map-based (from Lemmy)

```
Input:  flat CommentItem[] sorted by created_at ASC
Output: CommentNode[] tree (roots with nested children)

Pass 1: for each item → map.set(item.id, { ...item, children: [] })
Pass 2: for each item →
           if parentId && map.has(parentId) → parent.children.push(node)
           else → roots.push(node)
```

No recursive descent. Pre-sorted input means children inherit insertion order.

**Orphan handling:** If `parentId` references a missing node (data integrity issue, filtered out), the comment becomes a root. Visible but detached — graceful degradation.

**Key file:** `src/features/comments/hooks/use-comments.ts`

---

## Optimistic Updates

### Add Comment

Uses TanStack Query's optimistic lifecycle:

```
onMutate:   cancelQueries → snapshot → insert synthetic item into cache
onError:    restore snapshot
onSettled:  invalidateQueries (refetch real data)
```

The synthetic item uses a `optimistic-{timestamp}` ID. `buildTree` only uses `parentId` for wiring, so the temporary ID works for display until the server response replaces it.

### Delete Comment

No optimistic update. `onSettled` invalidates and refetches. Fast enough (~100ms) that UI delay is imperceptible.

---

## Thread Rendering

Reddit/YouTube-style with continuous vertical connector lines and curved elbows:

```
[avatar] Username · 2h ago
 │       "this is great"
 │       Reply · Delete · Hide
 │
 │  ╰── [avatar] Bob · 45m ago
 │   │           "right??"
 │   │           Reply
 │   │
 │   ╰── [avatar] Charlie · 30m ago
 │                "literally me"
```

- Thread lines are clickable (collapse/expand subtree)
- Hover: neutral-200 → blue-500
- Collapsed: shows descendant count (`+5 more replies`)
- Indent: 12px (`ml-3`) per depth. At depth 7: 84px, leaving 259px for text on 375px mobile

**Key files:**
- `src/features/comments/components/comment-item.tsx` — recursive comment rendering
- `src/features/comments/components/comment-section.tsx` — orchestrator
- `src/features/comments/components/comment-input.tsx` — auth-gated input with char limit

---

## Error Codes

| Code | Status | Trigger |
|---|---|---|
| `COMMENT_NOT_FOUND` | 404 | Parent comment doesn't exist |
| `COMMENT_DEPTH_EXCEEDED` | 400 | (defined but unused — server flattens instead) |
| `CROSS_MEME_REPLY` | 400 | Parent belongs to a different meme |
| `UNAUTHORIZED` | 401 | No session on POST/DELETE |
| `FORBIDDEN` | 403 | Deleting someone else's comment |

**Key file:** `src/lib/errors.ts`
