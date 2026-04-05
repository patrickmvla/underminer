'use client'

import { useState, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, X, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { client } from '@/lib/rpc'

type UploadState = 'idle' | 'uploading' | 'success' | 'error'

export function UploadForm() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [state, setState] = useState<UploadState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)

  const handleFile = useCallback((f: File) => {
    if (!f.type.startsWith('image/')) {
      setError('Please select an image file')
      return
    }
    if (f.size > 10 * 1024 * 1024) {
      setError('File must be under 10MB')
      return
    }
    setFile(f)
    setError(null)
    const url = URL.createObjectURL(f)
    setPreview(url)
  }, [])

  const clearFile = () => {
    if (preview) URL.revokeObjectURL(preview)
    setFile(null)
    setPreview(null)
    setError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      const f = e.dataTransfer.files[0]
      if (f) handleFile(f)
    },
    [handleFile],
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) return

    setState('uploading')
    setError(null)

    try {
      const formData = new FormData()
      formData.append('file', file)
      if (title.trim()) formData.append('title', title.trim())

      const res = await fetch('/api/memes/upload', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      })

      if (!res.ok) {
        const data = await res.json().catch(() => null)
        throw new Error(data?.error?.message || 'Upload failed')
      }

      setState('success')
      const data = await res.json()

      if (data.status === 'approved') {
        router.push(`/m/${data.slug}`)
      } else {
        // Pending approval — go back to feed
        router.push('/')
      }
    } catch (err) {
      setState('error')
      setError(err instanceof Error ? err.message : 'Upload failed')
    }
  }

  const isUploading = state === 'uploading'

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Drop zone */}
      {!preview ? (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`
            flex flex-col items-center justify-center gap-3 rounded border-2 border-dashed
            px-6 py-16 cursor-pointer transition-colors
            ${dragOver ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200 hover:border-neutral-400'}
          `}
        >
          <Upload size={24} className="text-neutral-400" />
          <p className="text-sm text-neutral-500">
            Drop an image here or click to browse
          </p>
          <p className="text-xs text-neutral-400">
            JPEG, PNG, GIF, WebP · Max 10MB
          </p>
        </div>
      ) : (
        <div className="relative">
          <img
            src={preview}
            alt="Preview"
            className="w-full rounded"
            style={{ maxHeight: '60vh', objectFit: 'contain' }}
          />
          <button
            type="button"
            onClick={clearFile}
            className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleFile(f)
        }}
        className="hidden"
      />

      {/* Title */}
      <input
        type="text"
        placeholder="Title (optional)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={200}
        disabled={isUploading}
        className="w-full rounded border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-400 transition-colors disabled:opacity-50"
      />

      {/* Error */}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      {/* Submit */}
      <Button
        type="submit"
        disabled={!file || isUploading}
        className="w-full cursor-pointer"
      >
        {isUploading ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Uploading...
          </>
        ) : (
          'Submit meme'
        )}
      </Button>
    </form>
  )
}
