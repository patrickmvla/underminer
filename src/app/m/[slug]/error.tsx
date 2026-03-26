'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function MemeError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <main className="flex flex-col flex-1 items-center justify-center">
      <div className="mx-auto max-w-[600px] px-4 text-center space-y-4">
        <h2 className="text-lg font-semibold">Couldn't load this meme</h2>
        <p className="text-sm text-neutral-500">
          Something went wrong loading this page.
        </p>
        <div className="flex gap-3 justify-center">
          <Button
            variant="outline"
            onClick={() => unstable_retry()}
            className="cursor-pointer"
          >
            Try again
          </Button>
          <Button variant="ghost" asChild className="cursor-pointer">
            <Link href="/">Back to feed</Link>
          </Button>
        </div>
      </div>
    </main>
  )
}
