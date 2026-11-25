// Small browser helpers that must never throw.

// Share via the phone's share sheet where there is one; otherwise copy to
// the clipboard. Returns what happened so the caller can say so.
export async function shareOrCopy(text: string, title = 'TogetherFit'): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title, text })
      return 'shared'
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'cancelled'
    // fall through to copying
  }

  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}

// "Seen this round's result" -- a per-device convenience (approved: local
// storage). Private windows or blocked storage just mean the result screen
// may show once more; nothing breaks.
const SEEN_PREFIX = 'tf-result-seen-'

export function hasSeenResult(roundId: string): boolean {
  try {
    return window.localStorage.getItem(SEEN_PREFIX + roundId) === '1'
  } catch {
    return true // can't remember -> don't keep redirecting
  }
}

export function markResultSeen(roundId: string): void {
  try {
    window.localStorage.setItem(SEEN_PREFIX + roundId, '1')
  } catch {
    // ignore
  }
}
