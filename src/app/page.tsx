import { Suspense } from 'react'
import { getFeedMemes } from '@/features/feed/services/meme-service'
import { MemeFeed } from '@/features/feed/components/meme-feed'
import { UserMenu } from '@/features/auth/components/user-menu'

function FeedSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[600px] px-4 py-6 space-y-4">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="animate-pulse space-y-3">
          <div className="h-4 w-32 bg-neutral-200 rounded" />
          <div className="aspect-square w-full bg-neutral-200 rounded" />
          <div className="h-4 w-48 bg-neutral-200 rounded" />
        </div>
      ))}
    </div>
  )
}

async function Feed() {
  const data = await getFeedMemes()

  // Serialize for the client boundary — Dates become ISO strings
  // This matches the shape the RPC client returns (JSON has no Date type)
  const initialData = JSON.parse(JSON.stringify(data))

  return <MemeFeed initialData={initialData} />
}

export default function HomePage() {
  return (
    <main className="flex flex-col flex-1">
      <header className="border-b">
        <div className="mx-auto max-w-[600px] px-4 py-3 flex items-center justify-between">
          <h1 className="text-lg font-semibold">Underminer</h1>
          <UserMenu />
        </div>
      </header>
      <Suspense fallback={<FeedSkeleton />}>
        <Feed />
      </Suspense>
    </main>
  )
}
