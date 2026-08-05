import { useRouter } from 'vue-router'
import { supabase } from './useSupabase'

export function useAuth() {
  const router = useRouter()

  async function signUp(email: string, password: string) {
    const { error } = await supabase.auth.signUp({ email, password })

    if (error) {
      throw error
    }

    await router.push('/dashboard')
  }

  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      throw error
    }

    await router.push('/dashboard')
  }

  async function signOut() {
    try {
      await supabase.auth.signOut()
    } finally {
      await router.push('/')
    }
  }

  return { signUp, signIn, signOut }
}
