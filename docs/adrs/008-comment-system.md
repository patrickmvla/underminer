# ADR-008: Comment System

**Status:** Accepted
**Date:** 2026-04-05
**Decision Makers:** @mvula
**RFC:** [008-comment-system](../rfcs/008-comment-system.md)

## Context

Underminer needs threaded comments — not reactions, but conversations. Users should be able to have back-and-forth dialogs on a meme. We studied four production systems before making decisions:

| System | Stars | Storage Strategy |
|---|---|---|
| **Lemmy** | 14.3k | Postgres `ltree` materialized paths |
| **Lobsters** | 4.6k | Adjacency list + recursive CTE with binary sort keys |
| **Forem (dev.to)** | 22.6k | `ancestry` gem string paths |
| **Reddit** | archived | Adjacency list cached in Memcached |

## Decisions

### 1. Adjacency list with depth column — not ltree

Ltree requires a Postgres extension, adds schema complexity, and shines at 10k+ comment threads. Memes rarely exceed ~200 comments. A simple `parent_id` + `depth` column is sufficient and keeps the schema portable.

### 2. Flat API response, client-side tree assembly

Every production system we studied returns flat arrays. The client builds the tree with an O(n) Map-based algorithm. No server-side tree construction, no nested JSON.

### 3. Soft delete, never hard delete

Hard-deleting a parent orphans its children — they lose threading context and float to root level. Soft delete (`deleted_at` timestamp) preserves the tree topology. Deleted comments render as `[deleted]` placeholders. Adopted from Lobsters.

### 4. Depth cap at 7, flattened (not rejected)

At max depth, cap the stored `depth` value but keep `parentId` pointing at the direct parent. Do NOT re-parent to the grandparent — that breaks conversational context. Adopted from Lemmy and Forem.

### 5. Transaction-wrapped inserts

Comment insert + denormalized counter increment must be atomic. Prevents ghost comments and inflated counters.

### 6. Self-referential FK with `onDelete: 'set null'`

If a comment is hard-deleted (admin action), children become roots rather than cascade-deleting the subtree. Safety net behind soft delete.

### 7. Cross-meme validation on replies

Server verifies `parent.memeId === memeId` before creating a reply. Closes a data integrity hole where crafted API requests could create cross-meme threading.

## Consequences

### Positive
- Atomic writes prevent counter/insert desync
- Soft delete preserves thread structure — conversations remain readable
- Simple schema — no extensions, no complex migrations
- Optimistic updates make commenting feel instant

### Negative
- Soft-deleted comments accumulate (needs archival/cleanup later)
- No admin delete, no edit, no thread pagination yet
- All comments load at once (fine for meme-scale, not Reddit-scale)

### Future Work
- Admin soft delete (`"[removed by moderator]"`)
- Comment editing with history
- Thread pagination ("load more replies" at depth cutoff)
- Vote-based sorting (Wilson score, like Lobsters)
