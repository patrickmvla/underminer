import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import Link from 'next/link'
import Image from 'next/image'
import { Suspense } from 'react'
import { Loader2 } from 'lucide-react'
import { TimeAgo } from '@/components/ui/time-ago'
import { getMemeBySlug } from '@/features/meme-detail/services/meme-detail-service'
import { hasUserUpvoted } from '@/features/meme-detail/services/upvote-service'
import { auth } from '@/lib/auth'
import { UserMenu } from '@/features/auth/components/user-menu'
import { InteractionBar } from '@/features/meme-detail/components/interaction-bar'
import { CommentSection } from '@/features/comments/components/comment-section'

export default async function MemePage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const meme = await getMemeBySlug(slug)

  if (!meme) notFound()

  // Check if current user has upvoted
  const session = await auth.api.getSession({ headers: await headers() })
  const upvoted = session
    ? await hasUserUpvoted({ memeId: meme.id, userId: session.user.id })
    : false

  // TODO(r2-cdn): Replace with actual R2 CDN URL once domain is configured in next.config.ts
  // Should be: `https://${R2_CDN_DOMAIN}/${meme.r2Key}`
  const imageSrc = meme.r2Key.startsWith('seed/')
    ? `https://picsum.photos/seed/${meme.id}/${meme.width}/${meme.height}`
    : `https://picsum.photos/seed/${meme.id}/${meme.width}/${meme.height}`

  return (
    <main className="flex flex-col flex-1">
      <header className="border-b">
        <div className="mx-auto max-w-[600px] px-4 py-3 flex items-center justify-between">
          <Link href="/" className="text-lg font-semibold">Underminer</Link>
          <UserMenu />
        </div>
      </header>

      <article className="mx-auto w-full max-w-[600px] px-4">
        <div className="flex items-center gap-2 py-3">
          <Link href="/" className="text-xs text-neutral-400 hover:text-neutral-900 transition-colors cursor-pointer">
            &larr; Back
          </Link>
          <span className="text-neutral-200">&middot;</span>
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

        <InteractionBar
          memeId={meme.id}
          initialUpvoteCount={meme.upvoteCount}
          initialCommentCount={meme.commentCount}
          initialDownloadCount={meme.downloadCount}
          initialUpvoted={upvoted}
        />

        <Suspense fallback={<div className="flex items-center justify-center gap-2 py-10"><Loader2 className="size-4 text-neutral-400 animate-spin" /><span className="text-xs text-neutral-400">fetching the hot takes...</span></div>}>
          <CommentSection memeId={meme.id} commentCount={meme.commentCount} />
        </Suspense>
      </article>
    </main>
  )
}
