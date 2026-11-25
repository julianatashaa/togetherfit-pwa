import { boot } from 'quasar/wrappers'
import { supabase, toUserProfile } from '../composables/useSupabase'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'
import { useCoupleStore } from '../stores/couple'
import { useLiveStore } from '../stores/live'

export default boot(async () => {
  const authStore = useAuthStore()
  const profileStore = useProfileStore()
  const coupleStore = useCoupleStore()
  const liveStore = useLiveStore()

  const {
    data: { session }
  } = await supabase.auth.getSession()

  authStore.setUser(session?.user ? toUserProfile(session.user) : null)

  supabase.auth.onAuthStateChange((event, session) => {
    const previousId = authStore.user?.id
    authStore.setUser(session?.user ? toUserProfile(session.user) : null)

    // A different person (or nobody) is now signed in: forget everything
    // cached for the previous one, and close their live channel. A token
    // refresh for the same user keeps it all.
    if (event === 'SIGNED_OUT' || session?.user?.id !== previousId) {
      profileStore.reset()
      coupleStore.reset()
      liveStore.stop()
    }
  })
})
