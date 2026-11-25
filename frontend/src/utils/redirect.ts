import type { LocationQuery } from 'vue-router'

// Where to send the user after login/signup/onboarding, carried in the
// `?redirect=` query param (e.g. a /join/:code invite link opened while
// logged out). Only same-app paths are accepted: "/join/ABC" is fine,
// "//evil.com" or "https://evil.com" are not -- otherwise the param would be
// an open redirect.
export function safeRedirect(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value

  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
    return null
  }

  return raw
}

export function redirectQuery(query: LocationQuery): { redirect?: string } {
  const redirect = safeRedirect(query.redirect)
  return redirect ? { redirect } : {}
}
