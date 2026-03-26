import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function MemeNotFound() {
  return (
    <main className="flex flex-col flex-1 items-center justify-center">
      <div className="mx-auto max-w-[600px] px-4 text-center space-y-4">
        <h2 className="text-lg font-semibold">Meme not found</h2>
        <p className="text-sm text-neutral-500">
          This meme doesn't exist or was removed.
        </p>
        <Button variant="outline" asChild className="cursor-pointer">
          <Link href="/">Back to feed</Link>
        </Button>
      </div>
    </main>
  )
}
