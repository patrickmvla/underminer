'use client'

import { useCallback } from 'react'
import { MessageCircle, Loader2 } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from '@/components/ui/empty'
import { Button } from '@/components/ui/button'
import { useComments } from '../hooks/use-comments'
import { CommentItem } from './comment-item'
import { CommentInput } from './comment-input'

interface CommentSectionProps {
  memeId: string
  commentCount?: number
}

export function CommentSection({ memeId, commentCount }: CommentSectionProps) {
  const { data: session } = authClient.useSession()
  const { tree, isLoading, isError, refetch, addComment, removeComment } = useComments(memeId)

  const handleSubmit = useCallback(
    (content: string, parentId?: string | null) => {
      addComment.mutate({ content, parentId })
    },
    [addComment],
  )

  const handleDelete = useCallback(
    (commentId: string) => {
      removeComment.mutate({ commentId })
    },
    [removeComment],
  )

  const displayCount = tree.length > 0 ? tree.length : commentCount

  return (
    <section className="py-5">
      {/* Section header */}
      <div className="flex items-center gap-2 mb-4">
        <h2 className="text-sm font-semibold text-neutral-900">Comments</h2>
        {displayCount !== undefined && displayCount > 0 && (
          <span className="text-xs tabular-nums text-neutral-400 bg-neutral-100 px-1.5 py-0.5 rounded-md font-medium">
            {displayCount}
          </span>
        )}
      </div>

      {/* Top-level input for new root comments */}
      <CommentInput
        onSubmit={handleSubmit}
        isPending={addComment.isPending}
      />

      {/* Comment list */}
      <div className="mt-5">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-10">
            <Loader2 className="size-4 text-neutral-400 animate-spin" />
            <span className="text-xs text-neutral-400">fetching the hot takes...</span>
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-2 py-10">
            <p className="text-xs text-neutral-500">comments machine broke</p>
            <Button variant="outline" size="xs" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        ) : tree.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MessageCircle />
              </EmptyMedia>
              <EmptyTitle>dead silence</EmptyTitle>
              <EmptyDescription>be the first to drop a take</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="space-y-0.5">
            {tree.map((node) => (
              <CommentItem
                key={node.id}
                node={node}
                onSubmitReply={(content, parentId) => handleSubmit(content, parentId)}
                isReplyPending={addComment.isPending}
                onDelete={handleDelete}
                currentUserId={session?.user.id}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
