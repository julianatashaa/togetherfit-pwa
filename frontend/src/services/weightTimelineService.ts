import { supabase } from '../composables/useSupabase'

// Reads the single weight timeline (weigh_in_timeline view, migration 018):
// onboarding weight + old weekly check-ins + round start/end weigh-ins.
// The view is security_invoker, so RLS limits it to the caller and their
// partner.

export type TimelineKind = 'onboarding' | 'weekly' | 'round_start' | 'round_end'

export interface TimelinePoint {
  userId: string
  weighedAt: string
  weightKg: number
  kind: TimelineKind
  roundId: string | null
}

// Each user's most recent point (their current weight), keyed by user id.
// One small query per user (a couple is two people) rather than pulling
// everyone's whole history just to keep the last row.
export async function getLatestWeights(userIds: string[]): Promise<Map<string, TimelinePoint>> {
  const rows = await Promise.all(
    userIds.map(async (userId) => {
      const { data, error } = await supabase
        .from('weigh_in_timeline')
        .select('user_id, weighed_at, weight_kg, kind, round_id')
        .eq('user_id', userId)
        .order('weighed_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (error) {
        throw error
      }

      return data
    })
  )

  const latest = new Map<string, TimelinePoint>()

  for (const row of rows) {
    if (row) {
      latest.set(row.user_id, {
        userId: row.user_id,
        weighedAt: row.weighed_at,
        weightKg: Number(row.weight_kg),
        kind: row.kind,
        roundId: row.round_id
      })
    }
  }

  return latest
}

// Every point for the given users, oldest first -- for the History chart.
export async function getTimeline(userIds: string[]): Promise<TimelinePoint[]> {
  if (userIds.length === 0) return []

  const { data, error } = await supabase
    .from('weigh_in_timeline')
    .select('user_id, weighed_at, weight_kg, kind, round_id')
    .in('user_id', userIds)
    .order('weighed_at', { ascending: true })

  if (error) {
    throw error
  }

  return (data ?? []).map((row) => ({
    userId: row.user_id,
    weighedAt: row.weighed_at,
    weightKg: Number(row.weight_kg),
    kind: row.kind,
    roundId: row.round_id
  }))
}
