import Anthropic from '@anthropic-ai/sdk'
import { HttpError, type Caller } from './http.ts'

export const MODEL = Deno.env.get('KEEPER_AI_MODEL') || 'claude-opus-5-6'
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01' as const

/** Checks that AI is set up and that this person has some of today's allowance left. */
export async function aiClient(caller: Caller, kind: 'scan' | 'ask'): Promise<Anthropic> {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) throw new HttpError(503, 'ai_not_configured')
  const limit = Number(Deno.env.get(kind === 'scan' ? 'KEEPER_DAILY_SCANS' : 'KEEPER_DAILY_QUESTIONS') || (kind === 'scan' ? 30 : 60))
  const { data: allowed, error } = await caller.admin.rpc('use_ai_allowance', { p_user: caller.user.id, p_kind: kind, p_limit: limit })
  if (error) throw error
  if (!allowed) throw new HttpError(429, 'ai_daily_limit')
  return new Anthropic({ apiKey, timeout: 100_000, maxRetries: 1 })
}

/** Turns provider failures into codes the app can explain. Details stay in the server log. */
export async function callAi<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof HttpError) throw error
    console.error(error)
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError)
      throw new HttpError(503, 'ai_not_configured')
    if (error instanceof Anthropic.RateLimitError) throw new HttpError(503, 'ai_busy')
    if (error instanceof Anthropic.BadRequestError) throw new HttpError(422, 'ai_unreadable')
    throw new HttpError(502, 'ai_failed')
  }
}
