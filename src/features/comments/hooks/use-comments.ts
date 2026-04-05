'use client'

import {
  useQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query'
import { authClient } from '@/lib/auth-client'
import { client } from '@/lib/rpc'
import type { InferResponseType } from 'hono/client'

type FeedResponse = InferResponseType<typeof client.api.memes.$get>

type CommentsResponse = InferResponseType<
  (typeof client.api.memes)[':memeId']['comments']['$get']
>
type CommentItem = CommentsResponse['items'][number]

export type CommentNode = CommentItem & {
  children: CommentNode[]
}

/** Build a tree from the flat sorted array — O(n) with Map */
function buildTree(flat: CommentItem[]): CommentNode[] {
  const map = new Map<string, CommentNode>()
  const roots: CommentNode[] = []

  for (const item of flat) {
    map.set(item.id, { ...item, children: [] })
  }

  for (const item of flat) {
    const node = map.get(item.id)!
    if (item.parentId && map.has(item.parentId)) {
      map.get(item.parentId)!.children.push(node)
    } else {
      roots.push(node)
    }
  }

  return roots
}

function commentsQueryKey(memeId: string) {
  return ['comments', memeId] as const
}

export function useComments(memeId: string, initialData?: CommentsResponse) {
  const queryClient = useQueryClient()
  const { data: session } = authClient.useSession()

  function adjustFeedCommentCount(delta: number) {
    queryClient.setQueryData<InfiniteData<FeedResponse>>(
      ['memes'],
      (old) => {
        if (!old) return old
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.id === memeId
                ? { ...item, commentCount: Math.max(0, item.commentCount + delta) }
                : item,
            ),
          })),
        }
      },
    )
  }

  const query = useQuery({
    queryKey: commentsQueryKey(memeId),
    queryFn: async () => {
      const res = await client.api.memes[':memeId'].comments.$get({
        param: { memeId },
      })
      if (!res.ok) throw new Error('Failed to fetch comments')
      return res.json()
    },
    initialData,
    staleTime: 30_000,
  })

  const tree = query.data ? buildTree(query.data.items) : []

  const addComment = useMutation({
    mutationFn: async ({
      content,
      parentId,
    }: {
      content: string
      parentId?: string | null
    }) => {
      const res = await client.api.memes[':memeId'].comments.$post({
        param: { memeId },
        json: { content, parentId: parentId ?? null },
      })
      if (!res.ok) throw new Error('Failed to post comment')
      return res.json()
    },
    onMutate: async ({ content, parentId }) => {
      await queryClient.cancelQueries({ queryKey: commentsQueryKey(memeId) })
      const previous = queryClient.getQueryData<CommentsResponse>(commentsQueryKey(memeId))

      // Always insert optimistic item — session is checked before mutate is called
      const user = session?.user
      const optimisticItem = {
        id: `optimistic-${Date.now()}`,
        memeId,
        userId: user?.id ?? '',
        parentId: parentId ?? null,
        content,
        depth: 0,
        deletedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        user: {
          id: user?.id ?? '',
          name: user?.name ?? 'You',
          image: (user as Record<string, unknown>)?.image as string | null ?? null,
        },
      } as CommentItem

      queryClient.setQueryData<CommentsResponse>(commentsQueryKey(memeId), (old) =>
        old ? { items: [...old.items, optimisticItem] } : { items: [optimisticItem] },
      )
      adjustFeedCommentCount(1)

      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(commentsQueryKey(memeId), context.previous)
        adjustFeedCommentCount(-1)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: commentsQueryKey(memeId) })
    },
  })

  const removeComment = useMutation({
    mutationFn: async ({ commentId }: { commentId: string }) => {
      const res = await client.api.memes[':memeId'].comments[':commentId'].$delete({
        param: { memeId, commentId },
      })
      if (!res.ok) throw new Error('Failed to delete comment')
      return res.json()
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: commentsQueryKey(memeId) })
    },
  })

  return { ...query, tree, addComment, removeComment }
}
