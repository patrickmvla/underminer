export default function MemeLoading() {
  return (
    <main className="flex flex-col flex-1">
      <header className="border-b">
        <div className="mx-auto max-w-[600px] px-4 py-3">
          <div className="h-5 w-28 bg-neutral-200 rounded animate-pulse" />
        </div>
      </header>
      <article className="mx-auto w-full max-w-[600px] px-4">
        <div className="flex items-center gap-2 py-3">
          <div className="h-6 w-6 rounded-full bg-neutral-200 animate-pulse" />
          <div className="h-3 w-24 bg-neutral-200 rounded animate-pulse" />
          <div className="h-3 w-12 bg-neutral-100 rounded animate-pulse" />
        </div>
        <div className="w-full bg-neutral-100 rounded animate-pulse" style={{ aspectRatio: '1/1' }} />
        <div className="flex gap-6 py-3">
          <div className="h-4 w-14 bg-neutral-100 rounded animate-pulse" />
          <div className="h-4 w-14 bg-neutral-100 rounded animate-pulse" />
          <div className="h-4 w-14 bg-neutral-100 rounded animate-pulse" />
        </div>
      </article>
    </main>
  )
}
