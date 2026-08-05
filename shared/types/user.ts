export interface UserProfile {
  id: string
  name: string
  // Not stored on profiles -- lives on auth.users. Populated from the auth
  // session when available, not from the profiles table.
  email?: string
  avatarUrl?: string
  startingWeight?: number
  currentWeight?: number
  goalWeight?: number
}
