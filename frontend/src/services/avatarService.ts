import { supabase } from '../composables/useSupabase'

// Path's first segment must equal the uploading user's id -- required by
// the avatar_owner_* storage policies (see database/migrations/011).
export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const fileExt = file.name.split('.').pop() ?? 'jpg'
  const path = `${userId}/avatar.${fileExt}`

  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, file, { upsert: true, cacheControl: '3600' })

  if (error) {
    throw error
  }

  const { data } = supabase.storage.from('avatars').getPublicUrl(path)
  // Same path on every upload (upsert), so add a version stamp -- otherwise
  // browsers keep showing the old, cached photo for an hour.
  return `${data.publicUrl}?v=${Date.now()}`
}
