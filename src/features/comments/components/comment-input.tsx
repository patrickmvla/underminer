'use client'

import { useRef, useState, useEffect } from 'react'
import Image from 'next/image'
import { Send, X } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Field, FieldError } from '@/components/ui/field'

const MAX_LENGTH = 500

interface CommentInputProps {
  onSubmit: (content: string, parentId?: string | null) => void
  isPending: boolean
  /** When set, this is an inline reply input */
  replyTo?: { id: string; authorName: string } | null
  onCancelReply?: () => void
  /** Render as compact inline variant (no avatar, no padding) */
  inline?: boolean
  autoFocus?: boolean
}

export function CommentInput({
  onSubmit,
  isPending,
  replyTo,
  onCancelReply,
  inline = false,
  autoFocus = false,
}: CommentInputProps) {
  const { data: session } = authClient.useSession()
  const [content, setContent] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const remaining = MAX_LENGTH - content.length
  const overLimit = remaining < 0

  useEffect(() => {
    if (autoFocus && textareaRef.current) {
      textareaRef.current.focus()
    }
  }, [autoFocus])

  function triggerSignIn() {
    authClient.signIn.social({
      provider: 'google',
      callbackURL: window.location.href,
    }).catch(() => {})
  }

  function handleFocus() {
    if (!session) {
      textareaRef.current?.blur()
      triggerSignIn()
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!session) {
      triggerSignIn()
      return
    }
    const trimmed = content.trim()
    if (!trimmed || overLimit || isPending) return
    onSubmit(trimmed, replyTo?.id ?? null)
    setContent('')
    onCancelReply?.()
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      handleSubmit(e)
    }
    if (e.key === 'Escape' && inline) {
      onCancelReply?.()
    }
  }

  if (inline) {
    return (
      <form onSubmit={handleSubmit} className="mt-1.5 mb-1">
        <Field data-invalid={overLimit || undefined}>
          <div className="flex gap-2 items-end">
            <Textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onFocus={handleFocus}
              onKeyDown={handleKeyDown}
              placeholder={`Reply to ${replyTo?.authorName ?? ''}...`}
              aria-invalid={overLimit}
              className="min-h-8 resize-none text-xs py-1.5"
              disabled={isPending}
            />
            <Button
              type="submit"
              size="icon-xs"
              disabled={!content.trim() || overLimit || isPending}
            >
              <Send />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => onCancelReply?.()}
              className="text-neutral-400 hover:text-neutral-600"
            >
              <X />
            </Button>
          </div>
          {content.length > 0 && (
            <div className="flex items-center justify-between mt-1">
              <div className="flex-1">
                {overLimit && (
                  <FieldError>{Math.abs(remaining)} over limit</FieldError>
                )}
              </div>
              <span
                className={`text-[10px] tabular-nums ${
                  overLimit
                    ? 'text-destructive font-medium'
                    : remaining <= 50
                      ? 'text-amber-500'
                      : 'text-neutral-400'
                }`}
              >
                {remaining}
              </span>
            </div>
          )}
        </Field>
      </form>
    )
  }

  // Top-level input (for new root comments)
  return (
    <div className="pt-4">
      <form onSubmit={handleSubmit}>
        <Field data-invalid={overLimit || undefined}>
          <div className="flex gap-2.5 items-start">
            {session?.user.image ? (
              <Image
                src={session.user.image}
                alt=""
                width={24}
                height={24}
                className="mt-1.5 h-6 w-6 shrink-0 rounded-full"
              />
            ) : (
              <Avatar size="sm" className="mt-1.5 shrink-0">
                <AvatarFallback>
                  {session?.user.name?.charAt(0)?.toUpperCase() ?? '?'}
                </AvatarFallback>
              </Avatar>
            )}

            <div className="flex-1 min-w-0 space-y-1.5">
              <Textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onFocus={handleFocus}
                onKeyDown={handleKeyDown}
                placeholder="Add a comment..."
                aria-invalid={overLimit}
                className="min-h-9 resize-none text-[13px]"
                disabled={isPending}
              />
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  {overLimit && (
                    <FieldError>{Math.abs(remaining)} over limit</FieldError>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {content.length > 0 && (
                    <span
                      className={`text-[11px] tabular-nums ${
                        overLimit
                          ? 'text-destructive font-medium'
                          : remaining <= 50
                            ? 'text-amber-500'
                            : 'text-neutral-400'
                      }`}
                    >
                      {remaining}
                    </span>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!content.trim() || overLimit || isPending}
                  >
                    <Send />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Field>
      </form>
    </div>
  )
}
