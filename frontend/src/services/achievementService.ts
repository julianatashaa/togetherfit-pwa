import { supabase } from '../composables/useSupabase'

export interface AchievementStatus {
  code: string
  name: string
  description: string
  icon: string
  achieved: boolean
  unlockedAt: string | null
}

// Material Symbols (rounded) for each achievement code; the catalog's own
// `icon` column predates the icon set and is only a fallback.
const ICONS: Record<string, string> = {
  first_week: 'sym_r_handshake',
  '5kg_lost': 'sym_r_monitor_weight',
  '10_checkins': 'sym_r_military_tech'
}

// The viewer's own achievements (user_achievements is per person; awarded
// by the database -- migration 020). Unlocked first, newest first.
export async function getAchievementsWithStatus(userId: string): Promise<AchievementStatus[]> {
  const [catalogResult, unlockedResult] = await Promise.all([
    supabase.from('achievements').select('code, name, description, icon'),
    supabase.from('user_achievements').select('achievement_code, unlocked_at').eq('user_id', userId)
  ])

  if (catalogResult.error) {
    throw catalogResult.error
  }

  if (unlockedResult.error) {
    throw unlockedResult.error
  }

  const unlocked = new Map((unlockedResult.data ?? []).map((row) => [row.achievement_code, row.unlocked_at]))

  return (catalogResult.data ?? [])
    .map((row) => ({
      code: row.code,
      name: row.name,
      description: row.description ?? '',
      icon: ICONS[row.code] ?? 'sym_r_star',
      achieved: unlocked.has(row.code),
      unlockedAt: unlocked.get(row.code) ?? null
    }))
    .sort((a, b) => {
      if (a.achieved !== b.achieved) return a.achieved ? -1 : 1
      return (b.unlockedAt ?? '').localeCompare(a.unlockedAt ?? '')
    })
}
