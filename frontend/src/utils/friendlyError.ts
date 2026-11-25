// Turns any error into a sentence a person can act on. Never shows raw
// database / network / library text.
//
//   * Messages our own database functions raise on purpose (Postgres code
//     P0001, e.g. "Your partner just changed the proposal. Please review it
//     again.") are already written for people -- shown as they are.
//   * A handful of known login / sign-up messages get friendlier wording.
//   * Offline, expired-session and everything else get a calm fallback.

// An error the app raises on purpose, already worded for people.
export class FriendlyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FriendlyError'
  }
}

export interface ErrorLike {
  message?: string
  code?: string | number
  status?: number
  name?: string
}

const AUTH_MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, "That email and password don't match. Try again?"],
  [/user already registered|already been registered/i, "There's already an account with that email. Try logging in instead."],
  [/password should be at least/i, 'Your password needs at least 6 characters.'],
  [/unable to validate email address|invalid email/i, "That doesn't look like a valid email address."],
  [/email not confirmed/i, 'Please confirm your email address first.'],
  [/rate limit|too many requests/i, 'Too many tries in a row. Wait a minute and try again.']
]

export const OFFLINE_MESSAGE = "You seem to be offline. Check your connection and try again."
export const SESSION_MESSAGE = 'Your session has expired. Please log in again.'

export function friendlyError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const e = (err ?? {}) as ErrorLike
  const message = typeof e.message === 'string' ? e.message : ''

  // Raised on purpose (by our database functions, or by the app itself):
  // already human-friendly.
  if (err instanceof FriendlyError) return err.message
  if (e.code === 'P0001' && message) return message

  for (const [pattern, friendly] of AUTH_MESSAGES) {
    if (pattern.test(message)) return friendly
  }

  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(message)) {
    return OFFLINE_MESSAGE
  }

  if (e.status === 401 || /jwt|refresh token|not authenticated/i.test(message) || e.code === 'PGRST301') {
    return SESSION_MESSAGE
  }

  return fallback
}
