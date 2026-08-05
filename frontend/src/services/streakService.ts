import { supabase } from '../composables/useSupabase'

export interface CoupleStreak {
  successfulWeeks: number
  failedStreak: number
  consequenceLevel: number
}

const EMPTY_STREAK: CoupleStreak = { successfulWeeks: 0, failedStreak: 0, consequenceLevel: 0 }

// No row yet just means no check-ins have happened for this challenge --
// that's a normal starting state, not an error.
export async function getCoupleStreak(challengeId: string): Promise<CoupleStreak> {
  const { data, error } = await supabase
    .from('couple_challenge_streaks')
    .select('successful_weeks, failed_streak, consequence_level')
    .eq('challenge_id', challengeId)
    .maybeSingle()

  if (error) {
    throw error
  }

  if (!data) {
    return EMPTY_STREAK
  }

  return {
    successfulWeeks: data.successful_weeks,
    failedStreak: data.failed_streak,
    consequenceLevel: data.consequence_level
  }
}
