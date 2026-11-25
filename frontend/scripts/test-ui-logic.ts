// Unit tests for the UI decision logic: Home's next step per state, and
// friendly error messages.
//
//   cd frontend && npm run test:ui
import { nextStep } from '../src/utils/nextStep'
import { friendlyError, FriendlyError, OFFLINE_MESSAGE, SESSION_MESSAGE } from '../src/utils/friendlyError'
import type { PenaltyChange, Round } from '../src/services/roundService'
import { penaltyEditsLabel, penaltyEditsLeft, penaltyLock } from '../src/utils/penaltyEdits'

let failed = 0
function expect(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'} - ${label}${ok ? '' : ` :: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`}`)
}

const ME = 'me'
const P = 'partner'
const NOW = new Date('2026-12-02T03:00:00Z')

function round(over: Partial<Round>): Round {
  return {
    id: 'r1',
    period: 'weekly',
    targetKg: 0.5,
    penalty: 'Treat to a meal',
    status: 'active',
    proposedBy: P,
    version: 1,
    startsAt: '2026-11-25T07:00:00Z',
    endsAt: '2026-12-02T15:59:59Z',
    checkinOpensAt: '2026-12-01T16:00:00Z',
    createdAt: '2026-11-25T06:00:00Z',
    timezone: 'Asia/Kuala_Lumpur',
    partners: [
      { userId: ME, agreedAt: 'x', penaltyDoneAt: null, result: null },
      { userId: P, agreedAt: 'x', penaltyDoneAt: null, result: null }
    ],
    weighIns: [],
    penaltyEditsUsed: 0,
    penaltyChanges: [],
    ...over
  }
}
const start = (u: string) => ({ userId: u, kind: 'start' as const, weightKg: 80, source: 'entered' as const, weighedAt: 'x' })
const end = (u: string, w = 79) => ({ userId: u, kind: 'end' as const, weightKg: w, source: 'entered' as const, weighedAt: 'x' })
const BEFORE_WINDOW = new Date('2026-11-28T03:00:00Z')

const k = (r: Round | null, now = NOW) => nextStep(r, ME, 'Hann', now).kind

// --- next step per state -------------------------------------------------------
expect('No round -> plan first', k(null), 'plan-first')
expect('I proposed -> waiting for agree (remind)', k(round({ status: 'proposed', proposedBy: ME })), 'waiting-agree')
expect('Remind action on waiting-agree', nextStep(round({ status: 'proposed', proposedBy: ME }), ME, 'Hann', NOW).action.remind, true)
expect('Partner proposed -> review', k(round({ status: 'proposed', proposedBy: P })), 'review')
expect('Active, no start weight, before window -> start weight', k(round({ weighIns: [] }), BEFORE_WINDOW), 'start-weight')
expect('Active, start weight, before window -> countdown', k(round({ weighIns: [start(ME)] }), BEFORE_WINDOW), 'countdown')
expect('Window open, not checked in -> check in', k(round({ weighIns: [start(ME), start(P)] })), 'check-in')
expect('Window open, no start weight -> still check in (fallback/prompt there)', k(round({ weighIns: [] })), 'check-in')
expect('Window open, I checked in, partner not -> waiting', k(round({ weighIns: [start(ME), end(ME)] })), 'waiting-checkin')
expect('Window open, both checked in -> both in', k(round({ weighIns: [start(ME), end(ME), end(P)] })), 'both-checked-in')
// --- penalty edits (023) -------------------------------------------------------
const change = (by: string, status: PenaltyChange['status'] = 'pending'): PenaltyChange => ({
  id: 'c1', editNumber: 1, stage: 'round', requestedBy: by, oldPenalty: 'Treat to a meal', newPenalty: '30-minute walk',
  status, respondedBy: null, createdAt: 'x', resolvedAt: null
})
expect('Partner asked to change the penalty -> penalty-change step', k(round({ weighIns: [start(ME)], penaltyChanges: [change(P)] }), BEFORE_WINDOW), 'penalty-change')
expect('My own pending request -> no penalty-change step', k(round({ weighIns: [start(ME)], penaltyChanges: [change(ME)] }), BEFORE_WINDOW), 'countdown')
expect('Pending change after the window opened -> check in instead', k(round({ weighIns: [start(ME)], penaltyChanges: [change(P)] })), 'check-in')
expect('Edits left label', penaltyEditsLabel(penaltyEditsLeft(round({ penaltyEditsUsed: 1 }))), 'Penalty edits left: 2 of 3')
expect('Lock: none before the window with edits left', penaltyLock(round({}), BEFORE_WINDOW), null)
expect('Lock: window open wins', penaltyLock(round({ penaltyEditsUsed: 3 }), NOW), 'window-open')
expect('Lock: no edits left', penaltyLock(round({ penaltyEditsUsed: 3 }), BEFORE_WINDOW), 'no-edits')
expect('Lock: one pending at a time', penaltyLock(round({ penaltyEditsUsed: 1, penaltyChanges: [change(P)] }), BEFORE_WINDOW), 'pending')
expect('Lock: none for a proposal (form decides)', penaltyLock(round({ status: 'proposed' }), BEFORE_WINDOW), null)

expect('Passed -> passed', k(round({ status: 'passed' })), 'passed')
expect('Failed, my penalty not done -> owe penalty (berry)', [k(round({ status: 'failed' })), nextStep(round({ status: 'failed' }), ME, 'Hann', NOW).tone], ['owe-penalty', 'berry'])
expect('Owe penalty shows the penalty text', nextStep(round({ status: 'failed' }), ME, 'Hann', NOW).body, 'Treat to a meal')
const myDone = round({ status: 'failed', partners: [{ userId: ME, agreedAt: 'x', penaltyDoneAt: 'y', result: 'failed' }, { userId: P, agreedAt: 'x', penaltyDoneAt: null, result: 'passed' }] })
expect('Failed, mine done, partner not -> penalty done, waiting', [k(myDone), nextStep(myDone, ME, 'Hann', NOW).title], ['penalty-done', "Your part's done. Waiting on Hann."])
const bothDone = round({ status: 'failed', partners: [{ userId: ME, agreedAt: 'x', penaltyDoneAt: 'y', result: 'failed' }, { userId: P, agreedAt: 'x', penaltyDoneAt: 'z', result: 'passed' }] })
expect('Failed, both done -> all square', nextStep(bothDone, ME, 'Hann', NOW).title, 'All square. Fresh start?')
expect('Every state has exactly one main action', [null, round({}), round({ status: 'passed' }), round({ status: 'failed' })].every((r) => !!nextStep(r, ME, 'Hann', NOW).action.label), true)

// --- friendly errors ------------------------------------------------------------
expect('Our own database messages pass through', friendlyError({ code: 'P0001', message: 'Your partner just changed the proposal. Please review it again.' }), 'Your partner just changed the proposal. Please review it again.')
expect('Raw constraint errors are hidden', friendlyError({ code: '23514', message: 'new row for relation "rounds" violates check constraint "rounds_check2"' }), 'Something went wrong. Please try again.')
expect('Custom fallback used for unknown errors', friendlyError({ code: '42501', message: 'permission denied for table rounds' }, 'Could not save.'), 'Could not save.')
expect('PostgREST errors are hidden', friendlyError({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }), 'Something went wrong. Please try again.')
expect('Offline', friendlyError(new TypeError('Failed to fetch')), OFFLINE_MESSAGE)
expect('Expired session', friendlyError({ message: 'JWT expired', code: 'PGRST301' }), SESSION_MESSAGE)
expect('Wrong password', friendlyError({ name: 'AuthApiError', message: 'Invalid login credentials', status: 400 }), "That email and password don't match. Try again?")
expect('Email already used', friendlyError({ message: 'User already registered' }), "There's already an account with that email. Try logging in instead.")
expect('Short password', friendlyError({ message: 'Password should be at least 6 characters.' }), 'Your password needs at least 6 characters.')
expect('App-raised friendly messages pass through', friendlyError(new FriendlyError('There is no round running right now.')), 'There is no round running right now.')
expect('Plain library Errors are hidden', friendlyError(new Error('Cannot read properties of undefined')), 'Something went wrong. Please try again.')
expect('Nothing at all', friendlyError(undefined), 'Something went wrong. Please try again.')

console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exitCode = failed ? 1 : 0
