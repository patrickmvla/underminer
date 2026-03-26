'use client'

import { useRef, useEffect } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { InferResponseType } from 'hono/client'
import type { client } from '@/lib/rpc'
import { useInfiniteMemes } from '../hooks/use-infinite-memes'
import { MemeCard } from './meme-card'

type FeedResponse = InferResponseType<typeof client.api.memes.$get>

export function MemeFeed({ initialData }: { initialData?: FeedResponse }) {
  const scrollRef = useRef<HTMLDivElement>(null)

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isError,
    error,
    refetch,
  } = useInfiniteMemes(initialData)

  const allMemes = data?.pages.flatMap((p) => p.items) ?? []

  const virtualizer = useVirtualizer({
    count: hasNextPage ? allMemes.length + 1 : allMemes.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 400,
    overscan: 3,
  })

  const virtualItems = virtualizer.getVirtualItems()

  useEffect(() => {
    const lastItem = virtualItems.at(-1)
    if (!lastItem) return
    if (
      lastItem.index >= allMemes.length - 1 &&
      hasNextPage &&
      !isFetchingNextPage
    ) {
      fetchNextPage()
    }
  }, [virtualItems, allMemes.length, hasNextPage, isFetchingNextPage, fetchNextPage])

  if (isError) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-neutral-500">Couldn't load memes</p>
        <button
          onClick={() => refetch()}
          className="mt-2 text-sm font-medium hover:underline"
        >
          Try again
        </button>
      </div>
    )
  }

  if (allMemes.length === 0 && !hasNextPage) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-neutral-500">No memes yet. Check back soon.</p>
      </div>
    )
  }

  return (
    <div ref={scrollRef} className="flex-1 overflow-auto">
      <div
        className="relative w-full"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualItems.map((vItem) => {
          const isLoader = vItem.index >= allMemes.length

          return (
            <div
              key={vItem.key}
              data-index={vItem.index}
              ref={virtualizer.measureElement}
              className="absolute left-0 w-full px-4"
              style={{
                top: 0,
                transform: `translateY(${vItem.start}px)`,
              }}
            >
              <div className="mx-auto max-w-[600px]">
                {isLoader ? (
                  <div className="py-8 text-center">
                    <p className="text-sm text-neutral-400">Loading more...</p>
                  </div>
                ) : (
                  <MemeCard meme={allMemes[vItem.index]!} index={vItem.index} />
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
