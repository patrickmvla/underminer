'use client'

import { useState, useEffect } from 'react'
import { formatDistanceToNow } from 'date-fns'

export function TimeAgo({ date }: { date: string }) {
  const [timeAgo, setTimeAgo] = useState(() =>
    formatDistanceToNow(new Date(date), { addSuffix: true })
  )

  useEffect(() => {
    const interval = setInterval(() => {
      setTimeAgo(formatDistanceToNow(new Date(date), { addSuffix: true }))
    }, 60_000) // update every minute

    return () => clearInterval(interval)
  }, [date])

  return (
    <time dateTime={date} className="text-xs text-neutral-400">
      {timeAgo}
    </time>
  )
}
