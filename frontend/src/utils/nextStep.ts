// The ONE thing the user should do next, for Home's hero card. Pure, so
// every state is unit-tested (scripts/test-ui-logic.ts).
import type { Round, RoundWeighIn } from '../services/roundService'

export type NextStepKind =
  | 'plan-first'
  | 'waiting-agree'
  | 'review'
  | 'penalty-change'
  | 'start-weight'
  | 'countdown'
  | 'check-in'
  | 'waiting-checkin'
  | 'both-checked-in'
  | 'passed'
  | 'owe-penalty'
  | 'penalty-done'

export type Tone = 'coral' | 'mint' | 'berry'

export interface NextStep {
  kind: NextStepKind
  tone: Tone
  eyebrow: string
  title: string
  body: string
  action: { label: string; icon: string; to?: string; remind?: boolean }
  secondary?: { label: string; to: string }
}

function weighIn(round: Round, userId: string, kind: 'start' | 'end'): RoundWeighIn | undefined {
  return round.weighIns.find((w) => w.userId === userId && w.kind === kind)
}

export function nextStep(round: Round | null, myId: string, partnerName: string, now: Date): NextStep {
  const p = partnerName || 'your partner'

  if (!round) {
    return {
      kind: 'plan-first',
      tone: 'coral',
      eyebrow: "Let's get started",
      title: 'Ready for your first round?',
      body: 'Pick a goal and a penalty together. The round starts once you both agree.',
      action: { label: 'Plan your first round', icon: 'sym_r_flag', to: 'round' }
    }
  }

  if (round.status === 'proposed') {
    return round.proposedBy === myId
      ? {
          kind: 'waiting-agree',
          tone: 'coral',
          eyebrow: 'Proposal sent',
          title: `Waiting for ${p} to agree`,
          body: `Lose ${round.targetKg} kg each · penalty: ${round.penalty}`,
          action: { label: `Remind ${p}`, icon: 'sym_r_send', remind: true },
          secondary: { label: 'Edit proposal', to: 'round' }
        }
      : {
          kind: 'review',
          tone: 'coral',
          eyebrow: 'New proposal',
          title: `${p} proposed a round`,
          body: `Lose ${round.targetKg} kg each · penalty: ${round.penalty}`,
          action: { label: 'Review proposal', icon: 'sym_r_handshake', to: 'round' }
        }
  }

  if (round.status === 'active') {
    const myStart = weighIn(round, myId, 'start')
    const myEnd = weighIn(round, myId, 'end')
    const partnerEnd = round.partners.some((x) => x.userId !== myId && weighIn(round, x.userId, 'end'))
    const windowOpen = !!round.checkinOpensAt && now.getTime() >= new Date(round.checkinOpensAt).getTime()

    if (windowOpen && !myEnd) {
      return {
        kind: 'check-in',
        tone: 'coral',
        eyebrow: 'Check-in is open',
        title: 'Time to weigh in',
        body: 'Step on the scale and log your weight before the round ends.',
        action: { label: 'Check in now', icon: 'sym_r_monitor_weight', to: 'check-in' }
      }
    }

    if (windowOpen && myEnd && !partnerEnd) {
      return {
        kind: 'waiting-checkin',
        tone: 'mint',
        eyebrow: "You're checked in",
        title: `Waiting for ${p}`,
        body: `You logged ${myEnd.weightKg} kg. ${p} still needs to check in before the round ends.`,
        action: { label: `Remind ${p}`, icon: 'sym_r_send', remind: true },
        secondary: { label: 'Update my check-in', to: 'check-in' }
      }
    }

    if (windowOpen) {
      return {
        kind: 'both-checked-in',
        tone: 'mint',
        eyebrow: 'Both checked in',
        title: "You're both in!",
        body: 'Results arrive when the round ends. You can still correct your weight until then.',
        action: { label: 'Round details', icon: 'sym_r_flag', to: 'round' }
      }
    }

    // Partner asked to change the penalty (023); only answerable before
    // the check-in window opens.
    const pending = round.penaltyChanges?.find((c) => c.status === 'pending')
    if (pending && pending.requestedBy !== myId) {
      return {
        kind: 'penalty-change',
        tone: 'coral',
        eyebrow: 'Penalty change',
        title: `${p} wants to change the penalty`,
        body: `New penalty: ${pending.newPenalty}`,
        action: { label: 'Review the change', icon: 'sym_r_gavel', to: 'round' }
      }
    }

    if (!myStart) {
      return {
        kind: 'start-weight',
        tone: 'coral',
        eyebrow: 'One quick thing',
        title: 'Log your starting weight',
        body: 'Your result is measured from it, so weigh in early in the round.',
        action: { label: 'Record start weight', icon: 'sym_r_edit', to: 'round' }
      }
    }

    return {
      kind: 'countdown',
      tone: 'coral',
      eyebrow: 'Round in progress',
      title: 'Keep going, you two',
      body: `Lose ${round.targetKg} kg each by the end · penalty: ${round.penalty}`,
      action: { label: 'Round details', icon: 'sym_r_flag', to: 'round' }
    }
  }

  if (round.status === 'passed') {
    return {
      kind: 'passed',
      tone: 'mint',
      eyebrow: 'Round passed',
      title: 'You both made it!',
      body: 'No penalty this time. Keep the streak going?',
      action: { label: 'Plan the next round', icon: 'sym_r_flag', to: 'round' }
    }
  }

  // failed
  const mine = round.partners.find((x) => x.userId === myId)
  if (!mine?.penaltyDoneAt) {
    return {
      kind: 'owe-penalty',
      tone: 'berry',
      eyebrow: 'Round failed',
      title: 'You both owe the penalty:',
      body: round.penalty,
      action: { label: "I've done my penalty", icon: 'sym_r_check', to: 'round' },
      secondary: { label: 'Plan the next round', to: 'round' }
    }
  }

  const partnerDone = round.partners.some((x) => x.userId !== myId && x.penaltyDoneAt)
  return {
    kind: 'penalty-done',
    tone: 'coral',
    eyebrow: 'Penalty done',
    title: partnerDone ? 'All square. Fresh start?' : `Your part's done. Waiting on ${p}.`,
    body: 'Plan the next round whenever you are ready.',
    action: { label: 'Plan the next round', icon: 'sym_r_flag', to: 'round' }
  }
}

// The message the "Remind" button shares (or copies).
export function reminderText(kind: NextStepKind, partnerName: string, link: string): string {
  const name = partnerName || 'love'
  if (kind === 'waiting-agree') return `Hey ${name}, I proposed our next TogetherFit round. Have a look and agree: ${link}`
  if (kind === 'waiting-checkin') return `Hey ${name}, check-in is open and the round ends tonight. Don't forget to weigh in: ${link}`
  return `Hey ${name}, have a look at TogetherFit: ${link}`
}
