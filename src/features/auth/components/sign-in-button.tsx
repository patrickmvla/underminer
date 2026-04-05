'use client'

import { LogIn } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth-client'

export function SignInButton() {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() =>
        authClient.signIn.social({
          provider: 'google',
          callbackURL: '/',
        })
      }
      className="gap-1.5 cursor-pointer"
    >
      <LogIn />
      Sign in
    </Button>
  )
}
