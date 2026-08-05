import { boot } from 'quasar/wrappers'
import { supabase, toUserProfile } from '../composables/useSupabase'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'

export default boot(async () => {
  const authStore = useAuthStore()
  const profileStore = useProfileStore()

  const {
    data: { session }
  } = await supabase.auth.getSession()

  authStore.setUser(session?.user ? toUserProfile(session.user) : null)

  supabase.auth.onAuthStateChange((_event, session) => {
    authStore.setUser(session?.user ? toUserProfile(session.user) : null)
    profileStore.reset()
  })
})
