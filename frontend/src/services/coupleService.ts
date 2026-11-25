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

export interface CoupleInvite {
  code: string
  expiresAt: string
}

// Creates (or reuses) the caller's couple and issues a fresh invite code --
// see create_couple_invite() in database/migrations/014 for the actual
// authorization logic (not already paired, at most one live invite, etc).
// This never inserts into couples/couple_invites directly; there is no
// client insert policy for either table.
export async function createInvite(): Promise<CoupleInvite> {
  const { data, error } = await supabase.rpc('create_couple_invite')

  if (error) {
    throw error
  }

  const row = data?.[0]

  if (!row) {
    throw new Error('Unable to create an invite.')
  }

  return { code: row.code, expiresAt: row.expires_at }
}

// Redeems an invite code via join_couple_by_code() (014), which also
// starts the couple's first challenge if this pairing completes it.
// Returns the couple's id.
export async function joinCoupleByCode(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_couple_by_code', { p_code: code })

  if (error) {
    throw error
  }

  const row = data?.[0]

  if (!row) {
    throw new Error('Unable to join with that code.')
  }

  return row.couple_id
}

// The invite the caller most recently created for their own couple, if any
// is still open and unexpired -- lets a "waiting for partner" screen
// redisplay the code without minting a new one on every visit. RLS already
// scopes this to invites the caller created, so no explicit filter on
// created_by is needed.
export async function getMyPendingInvite(): Promise<CoupleInvite | null> {
  const { data, error } = await supabase
    .from('couple_invites')
    .select('code, expires_at')
    .is('used_by', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    throw error
  }

  return data ? { code: data.code, expiresAt: data.expires_at } : null
}

// The couple's time zone (migration 016). Round times are shown in it.
// Read-only in the app for now.
export async function getCoupleTimezone(coupleId: string): Promise<string | null> {
  const { data, error } = await supabase.from('couples').select('timezone').eq('id', coupleId).maybeSingle()

  if (error) {
    throw error
  }

  return data?.timezone ?? null
}
