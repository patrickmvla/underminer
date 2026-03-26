<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

Next.js 16 shipped breaking changes. Your training data is unreliable for this version. Do not assume any API, convention, config option, or file structure is the same as what you know.

**Before writing ANY Next.js code:**
1. Read the relevant guide in `node_modules/next/dist/docs/`
2. If no guide covers it, grep the Next.js source in `node_modules/next/dist/`
3. If still uncertain, search the web for Next.js 16 documentation

**Known breaking changes you WILL get wrong without checking:**
- `params`, `searchParams`, `cookies()`, `headers()` are all Promises — must be `await`ed
- `middleware.ts` is deprecated — renamed to `proxy.ts` with a `proxy` export
- `experimental.ppr` is removed — replaced by `cacheComponents: true`
- `cacheLife` and `cacheTag` are stable — drop the `unstable_` prefix
- Turbopack is the default bundler
- `dynamic`, `revalidate`, `fetchCache` route segment configs are replaced by `'use cache'` + `cacheLife`

**If you are about to write something and you are not certain it is correct for Next.js 16, stop. Read the docs. Then write.**

Assumptions are bugs.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:hono-agent-rules -->
# Hono — Read the Docs, Don't Guess

The full Hono documentation is at `docs/hono-llms.txt` (14K lines). This is the authoritative reference. Do not rely on training data for Hono APIs.

**Before writing ANY Hono code:**
1. Read the relevant section of `docs/hono-llms.txt`
2. Hono mounted inside Next.js has specific adapter requirements — check the Next.js adapter section
3. Hono RPC type inference depends on exact route definition patterns — check the RPC section

**Common mistakes to avoid:**
- Wrong import paths (Hono has multiple entry points: `hono`, `hono/middleware`, `hono/validator`, etc.)
- Incorrect middleware ordering (middleware runs in registration order)
- Missing `app.basePath()` when mounting under `/api`
- Wrong adapter for the deployment target (Next.js uses `@hono/node-server` or the Web Standards adapter)
- RPC type inference breaks if routes are not chained correctly — read the RPC docs

**If you need Hono information, read `docs/hono-llms.txt` first.**
<!-- END:hono-agent-rules -->
