import { hc } from 'hono/client'
import type { AppType } from '@/server/api'

export const client = hc<AppType>('/api', {
  init: {
    credentials: 'include',
  },
})
