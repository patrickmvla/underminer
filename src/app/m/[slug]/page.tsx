import { notFound } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowUp, MessageCircle, Download } from 'lucide-react'
import { TimeAgo } from '@/components/ui/time-ago'
import { Button } from '@/components/ui/button'
import { getMemeBySlug } from '@/features/meme-detail/services/meme-detail-service'

export default async function MemePage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const meme = await getMemeBySlug(slug)

  // notFound() at page level — before any Suspense — returns proper 404
  if (!meme) notFound()

  const imageSrc = meme.r2Key.startsWith('seed/')
    ? `https://picsum.photos/seed/${meme.id}/${meme.width}/${meme.height}`
    : `https://picsum.photos/seed/${meme.id}/${meme.width}/${meme.height}`

  return (
    <main className="flex flex-col flex-1">
      <header className="border-b">
        <div className="mx-auto max-w-[600px] px-4 py-3">
          <span className="text-lg font-semibold">Underminer</span>
        </div>
      </header>

      <article className="mx-auto w-full max-w-[600px] px-4">
        <div className="flex items-center gap-2 py-3">
          <Link href="/" className="text-xs text-neutral-400 hover:text-neutral-900 transition-colors cursor-pointer">
            &larr; Back
          </Link>
          <span className="text-neutral-200">·</span>
          {meme.author.image ? (
            <Image
              src={meme.author.image}
              alt=""
              width={24}
              height={24}
              className="h-6 w-6 rounded-full"
            />
          ) : (
            <div className="h-6 w-6 rounded-full bg-neutral-200" />
          )}
          <span className="text-sm font-medium">{meme.author.name}</span>
          <TimeAgo date={meme.createdAt.toISOString()} />
        </div>

        <Image
          src={imageSrc}
          alt={meme.ocrText || meme.title || 'Meme'}
          width={meme.width}
          height={meme.height}
          sizes="(max-width: 640px) 100vw, 600px"
          className="rounded"
          style={{ width: '100%', height: 'auto', maxHeight: '70vh', objectFit: 'contain' }}
          loading="eager"
          preload
        />

        {meme.title && (
          <p className="text-sm font-medium pt-3">{meme.title}</p>
        )}

        <div className="flex items-center gap-6 py-3 border-b border-neutral-100">
          <Button variant="ghost" size="sm" className="gap-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer">
            <ArrowUp size={18} />
            <span className="tabular-nums text-xs">{meme.upvoteCount}</span>
          </Button>
          <Button variant="ghost" size="sm" className="gap-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer">
            <MessageCircle size={18} />
            <span className="tabular-nums text-xs">{meme.commentCount}</span>
          </Button>
          <Button variant="ghost" size="sm" className="gap-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer">
            <Download size={18} />
            <span className="tabular-nums text-xs">{meme.downloadCount}</span>
          </Button>
        </div>

        {/* Comments section — Stage 4 */}
        <div className="py-6">
          <p className="text-sm text-neutral-400">Comments coming in Stage 4.</p>
        </div>
      </article>
    </main>
  )
}
