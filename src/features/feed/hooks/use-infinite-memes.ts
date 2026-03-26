'use client'

import { useInfiniteQuery } from '@tanstack/react-query'
import type { InferResponseType } from 'hono/client'
import { client } from '@/lib/rpc'

type FeedResponse = InferResponseType<typeof client.api.memes.$get>

async function fetchMemes(cursor?: string): Promise<FeedResponse> {
  const res = await client.api.memes.$get({
    query: cursor ? { cursor } : {},
  })
  if (!res.ok) throw new Error('Failed to fetch memes')
  return res.json()
}

export function useInfiniteMemes(initialData?: FeedResponse) {
  return useInfiniteQuery({
    queryKey: ['memes'],
    queryFn: ({ pageParam }) => fetchMemes(pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialPageParam: undefined as string | undefined,
    ...(initialData && {
      initialData: {
        pages: [initialData],
        pageParams: [undefined],
      },
    }),
  })
}
