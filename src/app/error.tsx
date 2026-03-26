'use client'

import { useEffect } from 'react'
import { Button } from '@/components/ui/button'

export default function Error({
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
        <h2 className="text-lg font-semibold">Something broke</h2>
        <p className="text-sm text-neutral-500">
          The feed couldn't load. This is on us, not you.
        </p>
        <Button
          variant="outline"
          onClick={() => unstable_retry()}
          className="cursor-pointer"
        >
          Try again
        </Button>
      </div>
    </main>
  )
}
