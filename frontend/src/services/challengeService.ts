import { supabase } from '../composables/useSupabase'

export interface ActiveChallenge {
  id: string
  coupleId: string
  weeklyTargetKg: number
  startDate: string
}

export async function getActiveChallenge(coupleId: string): Promise<ActiveChallenge | null> {
  const { data, error } = await supabase
    .from('challenges')
    .select('id, couple_id, weekly_target_kg, start_date')
    .eq('couple_id', coupleId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    throw error
  }

  if (!data) {
    return null
  }

  return {
    id: data.id,
    coupleId: data.couple_id,
    weeklyTargetKg: data.weekly_target_kg,
    startDate: data.start_date
  }
}
