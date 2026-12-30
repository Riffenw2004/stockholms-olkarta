/** An error with a message that is fit to show. */
export class AppError extends Error {
  constructor(message: string, readonly code = '') {
    super(message)
  }
}

const MESSAGES: Record<string, string> = {
  ai_not_configured: 'AI isn’t switched on for this KEEPER yet.',
  ai_daily_limit: 'You’ve used today’s AI allowance. It resets at midnight UTC.',
  ai_busy: 'The AI service is busy. Try again in a minute.',
  ai_failed: 'The AI service didn’t respond. Try again.',
  ai_unreadable: 'KEEPER couldn’t read this file.',
  ai_no_answer: 'KEEPER couldn’t answer that. Try asking in another way.',
  not_a_receipt: 'This doesn’t look like a receipt.',
  bad_file: 'KEEPER can’t read this type of file.',
  not_signed_in: 'Your session has ended. Sign in again.',
}

export function fromCode(code: string | undefined): AppError {
  return new AppError(MESSAGES[code ?? ''] ?? 'Something went wrong. Try again.', code)
}

export function messageOf(error: unknown): string {
  if (error instanceof AppError) return error.message
  const text = error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? '')
  if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(text))
    return 'No connection. Check your internet and try again.'
  console.error(error)
  return 'Something went wrong. Try again.'
}
