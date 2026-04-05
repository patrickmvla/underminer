'use client'

import { useState, useCallback } from 'react'
import { useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { ArrowUp, MessageCircle, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth-client'
import { client } from '@/lib/rpc'
import type { InferResponseType } from 'hono/client'

type FeedResponse = InferResponseType<typeof client.api.memes.$get>
type FeedMeme = FeedResponse['items'][number]

interface InteractionBarProps {
  memeId: string
  initialUpvoteCount: number
  initialCommentCount: number
  initialDownloadCount: number
  initialUpvoted: boolean
}

export function InteractionBar({
  memeId,
  initialUpvoteCount,
  initialCommentCount,
  initialDownloadCount,
  initialUpvoted,
}: InteractionBarProps) {
  const { data: session } = authClient.useSession()
  const queryClient = useQueryClient()
  const [upvoted, setUpvoted] = useState(initialUpvoted)
  const [upvoteCount, setUpvoteCount] = useState(initialUpvoteCount)
  const [downloadCount, setDownloadCount] = useState(initialDownloadCount)
  const [upvoting, setUpvoting] = useState(false)

  // Subscribe to comments cache — re-renders when comments are added/removed
  const { data: commentsData } = useQuery<{ items: unknown[] }>({
    queryKey: ['comments', memeId],
    queryFn: () => Promise.resolve({ items: [] }),
    enabled: false,
  })
  const commentCount = commentsData?.items
    ? commentsData.items.length
    : initialCommentCount

  /** Update a meme's fields directly in the feed infinite query cache */
  const updateFeedCache = useCallback(
    (updates: Partial<Pick<FeedMeme, 'upvoteCount' | 'commentCount' | 'downloadCount'>>) => {
      queryClient.setQueryData<InfiniteData<FeedResponse>>(
        ['memes'],
        (old) => {
          if (!old) return old
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === memeId ? { ...item, ...updates } : item,
              ),
            })),
          }
        },
      )
    },
    [queryClient, memeId],
  )

  async function handleUpvote() {
    if (!session) {
      authClient.signIn.social({ provider: 'google', callbackURL: window.location.href }).catch(() => {})
      return
    }
    if (upvoting) return

    const wasUpvoted = upvoted
    const newCount = wasUpvoted ? upvoteCount - 1 : upvoteCount + 1
    setUpvoted(!wasUpvoted)
    setUpvoteCount(newCount)
    updateFeedCache({ upvoteCount: newCount })
    setUpvoting(true)

    try {
      const res = await client.api.memes[':memeId'].upvote.$post({
        param: { memeId },
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      setUpvoted(data.upvoted)
    } catch {
      setUpvoted(wasUpvoted)
      setUpvoteCount(upvoteCount)
      updateFeedCache({ upvoteCount })
    } finally {
      setUpvoting(false)
    }
  }

  async function handleDownload() {
    client.api.memes[':memeId'].download.$post({
      param: { memeId },
    }).catch(() => {})

    const newCount = downloadCount + 1
    setDownloadCount(newCount)
    updateFeedCache({ downloadCount: newCount })
  }


  return (
    <div className="flex items-center gap-6 py-3 border-b border-neutral-100">
      <Button
        variant="ghost"
        size="sm"
        onClick={handleUpvote}
        className={`gap-1.5 cursor-pointer ${upvoted ? 'text-[#ff4500] hover:text-[#ff4500]/80' : 'text-neutral-500 hover:text-neutral-900'}`}
      >
        <ArrowUp size={18} className={upvoted ? 'fill-current' : ''} />
        <span className="tabular-nums text-xs">{upvoteCount}</span>
      </Button>
      <Button variant="ghost" size="sm" className="gap-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer">
        <MessageCircle size={18} />
        <span className="tabular-nums text-xs">{commentCount}</span>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={handleDownload}
        className="gap-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer"
      >
        <Download size={18} />
        <span className="tabular-nums text-xs">{downloadCount}</span>
      </Button>
    </div>
  )
}
