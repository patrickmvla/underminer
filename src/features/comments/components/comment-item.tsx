'use client'

import { useState } from 'react'
import { Reply, ChevronDown, Trash2, Minus } from 'lucide-react'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { TimeAgo } from '@/components/ui/time-ago'
import { CommentInput } from './comment-input'
import type { CommentNode } from '../hooks/use-comments'

const MAX_DEPTH = 7

interface CommentItemProps {
  node: CommentNode
  onSubmitReply: (content: string, parentId: string) => void
  isReplyPending: boolean
  onDelete?: (commentId: string) => void
  currentUserId?: string
}

export function CommentItem({
  node,
  onSubmitReply,
  isReplyPending,
  onDelete,
  currentUserId,
}: CommentItemProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [replying, setReplying] = useState(false)
  const hasChildren = node.children.length > 0
  const isDeleted = !!node.deletedAt
  const isOwner = currentUserId === node.userId
  const showChildren = (hasChildren || replying) && !collapsed

  const descendantCount = hasChildren ? countDescendants(node) : 0

  function handleReplySubmit(content: string) {
    onSubmitReply(content, node.id)
    setReplying(false)
  }

  return (
    <div>
      <div className="flex gap-2.5">
        {/* Left column: avatar + thread line */}
        <div className="flex flex-col items-center shrink-0">
          {collapsed ? (
            <button
              onClick={() => setCollapsed(false)}
              className="flex items-center justify-center h-6 w-6 rounded-full bg-neutral-100 hover:bg-neutral-200 transition-colors cursor-pointer"
              aria-label="Expand thread"
            >
              <ChevronDown className="size-3 text-neutral-500" />
            </button>
          ) : (
            <Avatar size="sm">
              {!isDeleted && node.user.image && (
                <AvatarImage src={node.user.image} alt={node.user.name} />
              )}
              <AvatarFallback>
                {isDeleted ? '?' : node.user.name?.charAt(0)?.toUpperCase()}
              </AvatarFallback>
            </Avatar>
          )}

          {showChildren && (
            <button
              onClick={() => setCollapsed(true)}
              className="group flex-1 w-6 flex justify-center cursor-pointer pt-1"
              aria-label="Collapse thread"
            >
              <div className="w-0.5 h-full bg-neutral-300 group-hover:bg-blue-500 transition-colors rounded-full" />
            </button>
          )}
        </div>

        {/* Right column: content + children */}
        <div className="flex-1 min-w-0 pb-1.5">
          <div className="flex items-center gap-1.5 min-h-6">
            {isDeleted ? (
              <span className="text-[13px] text-neutral-400 italic">[deleted]</span>
            ) : (
              <>
                <span className="text-[13px] font-semibold text-neutral-900 truncate">
                  {node.user.name}
                </span>
                <span className="text-neutral-300">&middot;</span>
                <TimeAgo date={node.createdAt} />
              </>
            )}
            {collapsed && (
              <button
                onClick={() => setCollapsed(false)}
                className="text-[11px] text-blue-600 hover:text-blue-700 font-medium transition-colors cursor-pointer"
              >
                +{descendantCount} {descendantCount === 1 ? 'reply' : 'replies'}
              </button>
            )}
          </div>

          {!collapsed && (
            isDeleted ? (
              <p className="text-[13px] leading-snug text-neutral-400 italic">
                this comment was deleted
              </p>
            ) : (
              <>
                <p className="mt-0.5 text-[13px] leading-snug text-neutral-700 whitespace-pre-wrap break-words">
                  {node.content}
                </p>

                <div className="flex items-center gap-1 mt-1.5 -ml-1.5">
                  {!replying && node.depth < MAX_DEPTH && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => setReplying(true)}
                      className="text-neutral-400 hover:text-neutral-700 gap-1"
                    >
                      <Reply className="size-3" />
                      Reply
                    </Button>
                  )}

                  {isOwner && onDelete && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => onDelete(node.id)}
                      className="text-neutral-400 hover:text-destructive gap-1"
                    >
                      <Trash2 className="size-3" />
                      Delete
                    </Button>
                  )}

                  {hasChildren && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => setCollapsed(true)}
                      className="text-neutral-400 hover:text-neutral-700 gap-1"
                    >
                      <Minus className="size-3" />
                      Hide
                    </Button>
                  )}
                </div>

                {replying && (
                  <CommentInput
                    onSubmit={(content) => handleReplySubmit(content)}
                    isPending={isReplyPending}
                    replyTo={{ id: node.id, authorName: node.user.name }}
                    onCancelReply={() => setReplying(false)}
                    inline
                    autoFocus
                  />
                )}
              </>
            )
          )}

          {/* Children */}
          {showChildren && (
            <div className="mt-2 space-y-1">
              {node.children.map((child) => (
                <div key={child.id} className="relative">
                  <div
                    className="absolute border-l-2 border-b-2 border-neutral-300 pointer-events-none"
                    style={{ left: -23, top: 0, width: 26, height: 15, borderBottomLeftRadius: 10 }}
                  />
                  <CommentItem
                    node={child}
                    onSubmitReply={onSubmitReply}
                    isReplyPending={isReplyPending}
                    onDelete={onDelete}
                    currentUserId={currentUserId}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function countDescendants(node: CommentNode): number {
  let count = node.children.length
  for (const child of node.children) {
    count += countDescendants(child)
  }
  return count
}
