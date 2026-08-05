import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { UserProfile } from '@shared/types/user'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserProfile | null>(null)
  const isAuthenticated = ref(false)

  function setUser(profile: UserProfile | null) {
    user.value = profile
    isAuthenticated.value = !!profile
  }

  function clearAuth() {
    user.value = null
    isAuthenticated.value = false
  }

  return { user, isAuthenticated, setUser, clearAuth }
})
