import { supabase } from '../composables/useSupabase'
import { DEFAULT_TIMEZONE } from '../utils/time'

export type RoundPeriod = 'weekly' | 'monthly'
export type RoundStatus = 'proposed' | 'active' | 'passed' | 'failed'
export type PartnerResult = 'passed' | 'failed' | 'missed'

export interface RoundSettings {
  period: RoundPeriod
  targetKg: number
  // Stored in the rounds.denda column.
  penalty: string
}

export interface RoundPartner {
  userId: string
  agreedAt: string | null
  // round_partners.denda_done_at
  penaltyDoneAt: string | null
  result: PartnerResult | null
}

export interface RoundWeighIn {
  userId: string
  kind: 'start' | 'end'
  weightKg: number
  // entered: typed in for this round; reused: weigh-in from <=48h before
  // the start; fallback: weigh-in from <=7 days before (see migration 016)
  source: 'entered' | 'reused' | 'fallback'
  weighedAt: string
}

// One penalty edit (migration 023). Proposal-stage edits apply at once
// ('applied'); in-round requests are 'pending' until the partner answers.
// 'withdrawn' (024): the requester took back their pending change; the edit
// stays used.
export type PenaltyChangeStatus = 'applied' | 'pending' | 'agreed' | 'declined' | 'expired' | 'withdrawn'

export interface PenaltyChange {
  id: string
  editNumber: number
  stage: 'proposal' | 'round'
  requestedBy: string
  oldPenalty: string
  newPenalty: string
  status: PenaltyChangeStatus
  respondedBy: string | null
  createdAt: string
  resolvedAt: string | null
}

export interface Round extends RoundSettings {
  id: string
  status: RoundStatus
  proposedBy: string
  version: number
  startsAt: string | null
  endsAt: string | null
  checkinOpensAt: string | null
  createdAt: string
  // The couple's time zone; all round times are displayed in it.
  timezone: string
  partners: RoundPartner[]
  weighIns: RoundWeighIn[]
  // Shared by both partners; at most PENALTY_EDIT_LIMIT per round (023).
  penaltyEditsUsed: number
  // Oldest first.
  penaltyChanges: PenaltyChange[]
}

export interface WeighIn {
  weightKg: number
  weighedAt: string
}

const ROUND_COLUMNS =
  'id, period, target_kg, denda, status, proposed_by, version, starts_at, ends_at, checkin_opens_at, created_at, penalty_edits_used'

const PENALTY_CHANGE_COLUMNS =
  'id, round_id, edit_number, stage, requested_by, old_denda, new_denda, status, responded_by, created_at, resolved_at'

function toPenaltyChange(c: any): PenaltyChange {
  return {
    id: c.id,
    editNumber: c.edit_number,
    stage: c.stage,
    requestedBy: c.requested_by,
    oldPenalty: c.old_denda,
    newPenalty: c.new_denda,
    status: c.status,
    respondedBy: c.responded_by,
    createdAt: c.created_at,
    resolvedAt: c.resolved_at
  }
}

// The couple's most recent round (any status), or null if they've never
// set one up. RLS already limits rows to the caller's own couple.
export async function getLatestRound(coupleId: string): Promise<Round | null> {
  const { data, error } = await supabase
    .from('rounds')
    .select(ROUND_COLUMNS)
    .eq('couple_id', coupleId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    throw error
  }

  if (!data) {
    return null
  }

  const [partners, weighIns, couple, changes] = await Promise.all([
    supabase.from('round_partners').select('user_id, agreed_at, denda_done_at, result').eq('round_id', data.id),
    supabase.from('round_weigh_ins').select('user_id, kind, weight_kg, source, weighed_at').eq('round_id', data.id),
    supabase.from('couples').select('timezone').eq('id', coupleId).maybeSingle(),
    supabase.from('round_penalty_changes').select(PENALTY_CHANGE_COLUMNS).eq('round_id', data.id).order('edit_number')
  ])

  for (const result of [partners, weighIns, couple, changes]) {
    if (result.error) throw result.error
  }

  return {
    id: data.id,
    period: data.period,
    targetKg: Number(data.target_kg),
    penalty: data.denda,
    status: data.status,
    proposedBy: data.proposed_by,
    version: data.version,
    startsAt: data.starts_at,
    endsAt: data.ends_at,
    checkinOpensAt: data.checkin_opens_at,
    createdAt: data.created_at,
    timezone: couple.data?.timezone || DEFAULT_TIMEZONE,
    partners: (partners.data ?? []).map((p) => ({
      userId: p.user_id,
      agreedAt: p.agreed_at,
      penaltyDoneAt: p.denda_done_at,
      result: p.result
    })),
    weighIns: (weighIns.data ?? []).map((w) => ({
      userId: w.user_id,
      kind: w.kind,
      weightKg: Number(w.weight_kg),
      source: w.source,
      weighedAt: w.weighed_at
    })),
    penaltyEditsUsed: data.penalty_edits_used ?? 0,
    penaltyChanges: (changes.data ?? []).map(toPenaltyChange)
  }
}

export interface RoundRecord {
  passed: number
  failed: number
  // Consecutive passed rounds, counting back from the most recent one.
  passStreak: number
}

// The couple's track record across finished rounds.
export async function getRoundRecord(coupleId: string): Promise<RoundRecord> {
  const { data, error } = await supabase
    .from('rounds')
    .select('status, ends_at')
    .eq('couple_id', coupleId)
    .in('status', ['passed', 'failed'])
    .order('ends_at', { ascending: false })

  if (error) {
    throw error
  }

  const statuses = (data ?? []).map((r) => r.status)
  const firstFail = statuses.indexOf('failed')

  return {
    passed: statuses.filter((s) => s === 'passed').length,
    failed: statuses.filter((s) => s === 'failed').length,
    passStreak: firstFail === -1 ? statuses.length : firstFail
  }
}

export function findWeighIn(round: Round, userId: string, kind: 'start' | 'end'): RoundWeighIn | null {
  return round.weighIns.find((w) => w.userId === userId && w.kind === kind) ?? null
}

// All writes go through the security definer functions in migrations
// 015/016, which enforce who may do what and when.

export async function proposeRound(settings: RoundSettings): Promise<string> {
  const { data, error } = await supabase.rpc('propose_round', {
    p_period: settings.period,
    p_target_kg: settings.targetKg,
    p_denda: settings.penalty
  })

  if (error) {
    throw error
  }

  return data
}

export async function updateRoundProposal(roundId: string, settings: RoundSettings): Promise<void> {
  const { error } = await supabase.rpc('update_round_proposal', {
    p_round_id: roundId,
    p_period: settings.period,
    p_target_kg: settings.targetKg,
    p_denda: settings.penalty
  })

  if (error) {
    throw error
  }
}

// `version` is the version the user was looking at when they tapped
// Agree -- the server rejects it if the proposal changed since.
export async function acceptRound(roundId: string, version: number): Promise<void> {
  const { error } = await supabase.rpc('accept_round', { p_round_id: roundId, p_version: version })

  if (error) {
    throw error
  }
}

// Deletes a proposal that hasn't started (either partner, 023).
export async function cancelRoundProposal(roundId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_round_proposal', { p_round_id: roundId })

  if (error) {
    throw error
  }
}

// During a round: ask for a new penalty (uses one shared edit). `version`
// is the round version on screen when the user opened the form.
export async function requestPenaltyChange(roundId: string, penalty: string, version: number): Promise<void> {
  const { error } = await supabase.rpc('request_penalty_change', {
    p_round_id: roundId,
    p_denda: penalty,
    p_version: version
  })

  if (error) {
    throw error
  }
}

// The other partner's answer to the pending change, for the version they saw.
export async function respondPenaltyChange(roundId: string, version: number, agree: boolean): Promise<void> {
  const { error } = await supabase.rpc('respond_penalty_change', {
    p_round_id: roundId,
    p_version: version,
    p_agree: agree
  })

  if (error) {
    throw error
  }
}

// Takes back the caller's own pending change (024). Doesn't refund the edit.
export async function withdrawPenaltyChange(roundId: string): Promise<void> {
  const { error } = await supabase.rpc('withdraw_penalty_change', { p_round_id: roundId })

  if (error) {
    throw error
  }
}

export async function recordStartWeight(roundId: string, weightKg: number): Promise<void> {
  const { error } = await supabase.rpc('record_start_weight', { p_round_id: roundId, p_weight_kg: weightKg })

  if (error) {
    throw error
  }
}

export async function submitEndCheckin(roundId: string, weightKg: number): Promise<void> {
  const { error } = await supabase.rpc('submit_end_checkin', { p_round_id: roundId, p_weight_kg: weightKg })

  if (error) {
    throw error
  }
}

// Marks (or un-marks, after a mis-tap) the caller's own penalty for a
// failed round as done (set_denda_done, migrations 017/021).
export async function setPenaltyDone(roundId: string, done: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_denda_done', { p_round_id: roundId, p_done: done })

  if (error) {
    throw error
  }
}

// Closes any of the couple's rounds whose end time has passed (pass/fail).
// Called whenever round screens load; harmless to call repeatedly.
export async function evaluateMyRounds(): Promise<number> {
  const { data, error } = await supabase.rpc('evaluate_my_rounds')

  if (error) {
    throw error
  }

  return data ?? 0
}

// The caller's latest weigh-in before `before` (default now), from round
// weigh-ins or the old weekly check-ins.
export async function getMyLatestWeighIn(before?: string): Promise<WeighIn | null> {
  const { data, error } = await supabase.rpc('my_latest_weigh_in', before ? { p_before: before } : {})

  if (error) {
    throw error
  }

  const row = data?.[0]
  return row ? { weightKg: Number(row.weight_kg), weighedAt: row.weighed_at } : null
}

// Mirrors submit_end_checkin's fallback: an earlier weigh-in counts as the
// start weight only if it's from the 7 days before the round started.
export const FALLBACK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

export function isUsableFallback(weighIn: WeighIn | null, roundStartsAt: string | null): boolean {
  if (!weighIn || !roundStartsAt) return false
  const start = new Date(roundStartsAt).getTime()
  const at = new Date(weighIn.weighedAt).getTime()
  return at < start && at >= start - FALLBACK_WINDOW_MS
}

// Start weight may be changed during the round's first 24h (016).
export function canChangeStartWeight(round: Round, now: Date = new Date()): boolean {
  return !!round.startsAt && now.getTime() <= new Date(round.startsAt).getTime() + 24 * 60 * 60 * 1000
}

export function periodLabel(period: RoundPeriod): string {
  return period === 'weekly' ? '1 week' : '1 month'
}

// Finished rounds (passed/failed), newest first, each with both partners'
// results, penalty status and weigh-ins -- for the History list.
export async function getRoundHistory(coupleId: string): Promise<Round[]> {
  const [rounds, couple] = await Promise.all([
    supabase
      .from('rounds')
      .select(ROUND_COLUMNS)
      .eq('couple_id', coupleId)
      .in('status', ['passed', 'failed'])
      .order('ends_at', { ascending: false }),
    supabase.from('couples').select('timezone').eq('id', coupleId).maybeSingle()
  ])

  if (rounds.error) throw rounds.error
  if (couple.error) throw couple.error
  if (!rounds.data?.length) return []

  const ids = rounds.data.map((r) => r.id)
  const [partners, weighIns, changes] = await Promise.all([
    supabase.from('round_partners').select('round_id, user_id, agreed_at, denda_done_at, result').in('round_id', ids),
    supabase.from('round_weigh_ins').select('round_id, user_id, kind, weight_kg, source, weighed_at').in('round_id', ids),
    supabase.from('round_penalty_changes').select(PENALTY_CHANGE_COLUMNS).in('round_id', ids).order('edit_number')
  ])

  if (partners.error) throw partners.error
  if (weighIns.error) throw weighIns.error
  if (changes.error) throw changes.error

  return rounds.data.map((data) => ({
    id: data.id,
    period: data.period,
    targetKg: Number(data.target_kg),
    penalty: data.denda,
    status: data.status,
    proposedBy: data.proposed_by,
    version: data.version,
    startsAt: data.starts_at,
    endsAt: data.ends_at,
    checkinOpensAt: data.checkin_opens_at,
    createdAt: data.created_at,
    timezone: couple.data?.timezone || DEFAULT_TIMEZONE,
    partners: (partners.data ?? [])
      .filter((p) => p.round_id === data.id)
      .map((p) => ({ userId: p.user_id, agreedAt: p.agreed_at, penaltyDoneAt: p.denda_done_at, result: p.result })),
    weighIns: (weighIns.data ?? [])
      .filter((w) => w.round_id === data.id)
      .map((w) => ({
        userId: w.user_id,
        kind: w.kind,
        weightKg: Number(w.weight_kg),
        source: w.source,
        weighedAt: w.weighed_at
      })),
    penaltyEditsUsed: data.penalty_edits_used ?? 0,
    penaltyChanges: (changes.data ?? []).filter((c) => c.round_id === data.id).map(toPenaltyChange)
  }))
}

