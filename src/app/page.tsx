import { Suspense } from 'react'

function FeedSkeleton() {
  return (
    <div className="space-y-4">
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

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-[600px] px-4 flex-1">
      <header className="border-b py-3">
        <h1 className="text-lg font-semibold">Underminer</h1>
      </header>
      <Suspense fallback={<FeedSkeleton />}>
        <div className="py-6">
          <p className="text-sm text-neutral-500">Feed coming in Stage 2.</p>
        </div>
      </Suspense>
    </main>
  )
}
