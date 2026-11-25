import { supabase } from '../composables/useSupabase'

export type RoundPeriod = 'weekly' | 'monthly'
export type RoundStatus = 'proposed' | 'active' | 'passed' | 'failed'

export interface RoundSettings {
  period: RoundPeriod
  targetKg: number
  denda: string
}

export interface RoundPartner {
  userId: string
  agreedAt: string | null
  dendaDoneAt: string | null
}

export interface Round extends RoundSettings {
  id: string
  status: RoundStatus
  proposedBy: string
  version: number
  startsAt: string | null
  endsAt: string | null
  createdAt: string
  partners: RoundPartner[]
}

const ROUND_COLUMNS =
  'id, period, target_kg, denda, status, proposed_by, version, starts_at, ends_at, created_at'

// The couple's most recent round (any status), or null if they've never
// set one up. RLS already limits rows to the caller's own couple; the
// couple_id filter just makes the intent explicit.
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

  const partners = await supabase
    .from('round_partners')
    .select('user_id, agreed_at, denda_done_at')
    .eq('round_id', data.id)

  if (partners.error) {
    throw partners.error
  }

  return {
    id: data.id,
    period: data.period,
    targetKg: Number(data.target_kg),
    denda: data.denda,
    status: data.status,
    proposedBy: data.proposed_by,
    version: data.version,
    startsAt: data.starts_at,
    endsAt: data.ends_at,
    createdAt: data.created_at,
    partners: (partners.data ?? []).map((p) => ({
      userId: p.user_id,
      agreedAt: p.agreed_at,
      dendaDoneAt: p.denda_done_at
    }))
  }
}

// All writes go through the security definer functions in migration 015,
// which enforce who may do what (only the non-proposer can accept, etc).

export async function proposeRound(settings: RoundSettings): Promise<string> {
  const { data, error } = await supabase.rpc('propose_round', {
    p_period: settings.period,
    p_target_kg: settings.targetKg,
    p_denda: settings.denda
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
    p_denda: settings.denda
  })

  if (error) {
    throw error
  }
}

// `version` is the version the user was looking at when they tapped
// Setuju -- the server rejects it if the proposal changed since.
export async function acceptRound(roundId: string, version: number): Promise<void> {
  const { error } = await supabase.rpc('accept_round', { p_round_id: roundId, p_version: version })

  if (error) {
    throw error
  }
}

export function periodLabel(period: RoundPeriod): string {
  return period === 'weekly' ? '1 week' : '1 month'
}
