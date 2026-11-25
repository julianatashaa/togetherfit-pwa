import { useRoute, useRouter } from 'vue-router'
import { supabase } from './useSupabase'
import { safeRedirect } from '../utils/redirect'

export function useAuth() {
  const router = useRouter()
  const route = useRoute()

  // Honour ?redirect= (e.g. an invite link opened while logged out). For a
  // brand-new account the route guard then sends them through onboarding
  // first, still carrying the same redirect.
  function destination(): string {
    return safeRedirect(route.query.redirect) ?? '/home'
  }

  async function signUp(email: string, password: string) {
    const { error } = await supabase.auth.signUp({ email, password })

    if (error) {
      throw error
    }

    await router.push(destination())
  }

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      throw error
    }

    await router.push(destination())
  }

  async function signOut() {
    try {
      await supabase.auth.signOut()
    } finally {
      await router.push({ name: 'login' })
    }
  }

  return { signUp, signIn, signOut }
}
