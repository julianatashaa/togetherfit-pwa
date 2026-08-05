import { supabase } from '../composables/useSupabase'

export interface LatestCheckin {
  userId: string
  weightKg: number
  checkInDate: string
}

// One row per user: their most recent check-in for this challenge. Users
// with no check-ins yet simply don't appear in the result.
export async function getLatestCheckins(challengeId: string, userIds: string[]): Promise<LatestCheckin[]> {
  if (userIds.length === 0) {
    return []
  }

  const { data, error } = await supabase
    .from('weight_checkins_with_status')
    .select('user_id, weight_kg, check_in_date')
    .eq('challenge_id', challengeId)
    .in('user_id', userIds)
    .order('check_in_date', { ascending: false })

  if (error) {
    throw error
  }

  const latestByUser = new Map<string, LatestCheckin>()

  for (const row of data ?? []) {
    if (!latestByUser.has(row.user_id)) {
      latestByUser.set(row.user_id, {
        userId: row.user_id,
        weightKg: row.weight_kg,
        checkInDate: row.check_in_date
      })
    }
  }

  return Array.from(latestByUser.values())
}
