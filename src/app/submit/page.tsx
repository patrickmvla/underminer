import Link from 'next/link'
import { UploadForm } from '@/features/upload/components/upload-form'
import { UserMenu } from '@/features/auth/components/user-menu'

export default function SubmitPage() {
  return (
    <main className="flex flex-col flex-1">
      <header className="border-b">
        <div className="mx-auto max-w-[600px] px-4 py-3 flex items-center justify-between">
          <Link href="/" className="text-lg font-semibold">
            Underminer
          </Link>
          <UserMenu />
        </div>
      </header>
      <div className="mx-auto w-full max-w-[600px] px-4 py-6">
        <h2 className="text-base font-semibold mb-4">Submit a meme</h2>
        <UploadForm />
      </div>
    </main>
  )
}
