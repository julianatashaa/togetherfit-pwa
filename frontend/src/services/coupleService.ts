import { supabase } from '../composables/useSupabase'

export interface CoupleMembership {
  coupleId: string
  memberUserIds: string[]
}

// RLS on couple_members already scopes results to "my own row + my
// partner's row", so no explicit filter is needed here -- an empty result
// just means this user hasn't been paired into a couple yet.
export async function getMyCoupleMembership(): Promise<CoupleMembership | null> {
  const { data, error } = await supabase.from('couple_members').select('couple_id, user_id')

  if (error) {
    throw error
  }

  if (!data || data.length === 0) {
    return null
  }

  return {
    coupleId: data[0].couple_id,
    memberUserIds: data.map((row) => row.user_id)
  }
}
