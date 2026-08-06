import type { UserProfile } from '@shared/types/user'

// A profiles row now always exists after signup (see the on_auth_user_created
// trigger, database/migrations/013), so row-existence no longer means
// "onboarding done" -- the required fields onboarding fills in are what
// "done" means.
export function isProfileComplete(profile: UserProfile | null): boolean {
  return profile !== null && profile.startingWeight != null && profile.goalWeight != null
}
