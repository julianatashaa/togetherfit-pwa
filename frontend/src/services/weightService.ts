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

export async function getCheckinForDate(
  challengeId: string,
  userId: string,
  checkInDate: string
): Promise<LatestCheckin | null> {
  const { data, error } = await supabase
    .from('weight_checkins_with_status')
    .select('user_id, weight_kg, check_in_date')
    .eq('challenge_id', challengeId)
    .eq('user_id', userId)
    .eq('check_in_date', checkInDate)
    .maybeSingle()

  if (error) {
    throw error
  }

  return data ? { userId: data.user_id, weightKg: data.weight_kg, checkInDate: data.check_in_date } : null
}

export interface CreateCheckinInput {
  challengeId: string
  userId: string
  checkInDate: string
  weightKg: number
}

export async function createCheckin(input: CreateCheckinInput): Promise<LatestCheckin> {
  const { data, error } = await supabase
    .from('weight_checkins')
    .insert({
      challenge_id: input.challengeId,
      user_id: input.userId,
      check_in_date: input.checkInDate,
      weight_kg: input.weightKg
    })
    .select('user_id, weight_kg, check_in_date')
    .single()

  if (error) {
    throw error
  }

  return { userId: data.user_id, weightKg: data.weight_kg, checkInDate: data.check_in_date }
}
