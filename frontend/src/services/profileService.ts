import { supabase } from '../composables/useSupabase'
import type { UserProfile } from '@shared/types/user'
import type { Database } from '../types/supabase'

type ProfileRow = Database['public']['Tables']['profiles']['Row']
type ProfileSelection = Pick<
  ProfileRow,
  'id' | 'name' | 'avatar_url' | 'starting_weight_kg' | 'goal_weight_kg'
>

function toUserProfile(row: ProfileSelection): UserProfile {
  return {
    id: row.id,
    name: row.name,
    avatarUrl: row.avatar_url ?? undefined,
    startingWeight: row.starting_weight_kg ?? undefined,
    goalWeight: row.goal_weight_kg ?? undefined
  }
}

const PROFILE_COLUMNS = 'id, name, avatar_url, starting_weight_kg, goal_weight_kg'

export async function getProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    throw error
  }

  return data ? toUserProfile(data) : null
}

export async function getProfiles(userIds: string[]): Promise<UserProfile[]> {
  if (userIds.length === 0) {
    return []
  }

  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).in('id', userIds)

  if (error) {
    throw error
  }

  return (data ?? []).map(toUserProfile)
}

export interface CompleteProfileInput {
  id: string
  name: string
  startingWeightKg: number
  goalWeightKg: number
  avatarUrl?: string
}

// The profiles row already exists by this point -- created by the
// on_auth_user_created trigger (see database/migrations/013) the moment the
// user signed up. Onboarding fills in the rest, it never creates the row.
export async function completeProfile(input: CompleteProfileInput): Promise<UserProfile> {
  const { data, error } = await supabase
    .from('profiles')
    .update({
      name: input.name,
      starting_weight_kg: input.startingWeightKg,
      goal_weight_kg: input.goalWeightKg,
      avatar_url: input.avatarUrl ?? null
    })
    .eq('id', input.id)
    .select(PROFILE_COLUMNS)
    .single()

  if (error) {
    throw error
  }

  return toUserProfile(data)
}
