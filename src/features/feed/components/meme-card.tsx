import Link from 'next/link'
import Image from 'next/image'
import { ArrowUp, MessageCircle, Download } from 'lucide-react'
import { Card, CardHeader, CardContent, CardFooter } from '@/components/ui/card'
import { TimeAgo } from '@/components/ui/time-ago'
import { Button } from '@/components/ui/button'
import type { InferResponseType } from 'hono/client'
import type { client } from '@/lib/rpc'

type FeedMeme = InferResponseType<typeof client.api.memes.$get>['items'][number]

function getImageSrc(meme: FeedMeme) {
  // Seed data uses placeholder keys — use picsum for dev
  if (meme.r2Key.startsWith('seed/')) {
    return `https://picsum.photos/seed/${meme.id}/${meme.width}/${meme.height}`
  }
  // TODO(r2-cdn): Replace with actual R2 CDN URL once domain is configured in next.config.ts
  // Should be: `https://${R2_CDN_DOMAIN}/${meme.r2Key}`
  return `https://picsum.photos/seed/${meme.id}/${meme.width}/${meme.height}`
}

export function MemeCard({ meme, index }: { meme: FeedMeme; index: number }) {
  return (
    <Card>
      <CardHeader>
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
        <TimeAgo date={meme.createdAt} />
      </CardHeader>

      <CardContent>
        <Link href={`/m/${meme.slug}`}>
          <Image
            src={getImageSrc(meme)}
            alt={meme.ocrText || meme.title || 'Meme'}
            width={meme.width}
            height={meme.height}
            sizes="(max-width: 640px) 100vw, 600px"
            className="rounded"
            style={{ width: '100%', height: 'auto', maxHeight: '70vh', objectFit: 'contain' }}
            loading={index < 3 ? 'eager' : 'lazy'}
            {...(meme.blurhash && {
              placeholder: 'blur' as const,
              blurDataURL: meme.blurhash,
            })}
          />
        </Link>
      </CardContent>

      <CardFooter>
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
      </CardFooter>
    </Card>
  )
}
