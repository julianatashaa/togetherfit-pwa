// Penalty edits (migration 023): what to show. The database enforces all of
// it (request_penalty_change / respond_penalty_change / update_round_proposal);
// these pure helpers only decide which buttons and explanations appear.
// Unit-tested in scripts/test-ui-logic.ts.
import type { PenaltyChange, Round } from '../services/roundService'

export const PENALTY_EDIT_LIMIT = 3

export function penaltyEditsLeft(round: Pick<Round, 'penaltyEditsUsed'>): number {
  return Math.max(0, PENALTY_EDIT_LIMIT - (round.penaltyEditsUsed ?? 0))
}

export function penaltyEditsLabel(left: number): string {
  return `Penalty edits left: ${left} of ${PENALTY_EDIT_LIMIT}`
}

export function pendingPenaltyChange(round: Round): PenaltyChange | null {
  return round.penaltyChanges.find((c) => c.status === 'pending') ?? null
}

export function checkinWindowOpen(round: Round, now: Date = new Date()): boolean {
  return !!round.checkinOpensAt && now.getTime() >= new Date(round.checkinOpensAt).getTime()
}

// Why a running round's penalty can't be changed right now, or null if it
// can. Mirrors request_penalty_change's checks, in the same order.
export type PenaltyLock = 'window-open' | 'no-edits' | 'pending' | null

export function penaltyLock(round: Round, now: Date = new Date()): PenaltyLock {
  if (round.status !== 'active') return null
  if (checkinWindowOpen(round, now)) return 'window-open'
  if (penaltyEditsLeft(round) === 0) return 'no-edits'
  if (pendingPenaltyChange(round)) return 'pending'
  return null
}

export function penaltyLockMessage(lock: PenaltyLock): string {
  switch (lock) {
    case 'window-open':
      return 'The penalty is locked because the check-in window is open.'
    case 'no-edits':
      return `All ${PENALTY_EDIT_LIMIT} penalty edits for this round have been used, so the penalty is locked until the round ends.`
    case 'pending':
      return 'A penalty change is already waiting for an answer. Only one change can be pending at a time.'
    default:
      return ''
  }
}
