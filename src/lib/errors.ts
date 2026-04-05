export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode,
    public readonly statusCode: number = 500,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'AppError'
  }

  toObject() {
    return {
      code: this.code,
      message: this.message,
      ...(this.details && { details: this.details }),
    }
  }
}

export type ErrorCode =
  | 'MEME_NOT_FOUND'
  | 'COMMENT_NOT_FOUND'
  | 'COMMENT_DEPTH_EXCEEDED'
  | 'UPLOAD_PROCESSING_FAILED'
  | 'R2_UPLOAD_FAILED'
  | 'R2_DELETE_FAILED'
  | 'OCR_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'ALREADY_UPVOTED'
  | 'RATE_LIMITED'
  | 'CROSS_MEME_REPLY'
  | 'INVALID_FILE_TYPE'
  | 'FILE_TOO_LARGE'
  | 'INTERNAL_ERROR'

export const Errors = {
  memeNotFound: (id: string) =>
    new AppError(`Meme ${id} not found`, 'MEME_NOT_FOUND', 404),
  commentNotFound: (id: string) =>
    new AppError(`Comment ${id} not found`, 'COMMENT_NOT_FOUND', 404),
  commentDepthExceeded: () =>
    new AppError('Maximum comment depth reached', 'COMMENT_DEPTH_EXCEEDED', 400),
  uploadFailed: (reason: string) =>
    new AppError(`Upload failed: ${reason}`, 'UPLOAD_PROCESSING_FAILED', 500),
  r2Failed: (operation: string, cause?: Error) =>
    new AppError(`R2 ${operation} failed`, 'R2_UPLOAD_FAILED', 502, {
      cause: cause?.message,
    }),
  unauthorized: () =>
    new AppError('Authentication required', 'UNAUTHORIZED', 401),
  forbidden: () =>
    new AppError('Insufficient permissions', 'FORBIDDEN', 403),
  rateLimited: () =>
    new AppError('Rate limit exceeded', 'RATE_LIMITED', 429),
  crossMemeReply: () =>
    new AppError('Cannot reply to a comment on a different meme', 'CROSS_MEME_REPLY', 400),
} as const
