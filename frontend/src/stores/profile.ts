import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { UserProfile } from '@shared/types/user'
import { getProfile } from '../services/profileService'

export const useProfileStore = defineStore('profile', () => {
  const profile = ref<UserProfile | null>(null)
  const loaded = ref(false)

  async function loadProfile(userId: string): Promise<UserProfile | null> {
    const result = await getProfile(userId)
    profile.value = result
    loaded.value = true
    return result
  }

  function setProfile(value: UserProfile) {
    profile.value = value
    loaded.value = true
  }

  function reset() {
    profile.value = null
    loaded.value = false
  }

  return { profile, loaded, loadProfile, setProfile, reset }
})
