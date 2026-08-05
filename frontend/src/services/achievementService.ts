import { supabase } from '../composables/useSupabase'

export interface AchievementStatus {
  code: string
  name: string
  icon: string
  achieved: boolean
}

// The achievements card shows the current viewer's own progress, not a
// couple-wide combined list -- user_achievements is inherently per-user.
export async function getAchievementsWithStatus(userId: string): Promise<AchievementStatus[]> {
  const [catalogResult, unlockedResult] = await Promise.all([
    supabase.from('achievements').select('code, name, icon'),
    supabase.from('user_achievements').select('achievement_code').eq('user_id', userId)
  ])

  if (catalogResult.error) {
    throw catalogResult.error
  }

  if (unlockedResult.error) {
    throw unlockedResult.error
  }

  const unlockedCodes = new Set((unlockedResult.data ?? []).map((row) => row.achievement_code))

  return (catalogResult.data ?? []).map((row) => ({
    code: row.code,
    name: row.name,
    icon: row.icon ?? '',
    achieved: unlockedCodes.has(row.code)
  }))
}
