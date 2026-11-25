import { useRoute, useRouter } from 'vue-router'
import { safeRedirect } from '../utils/redirect'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'
import { completeProfile } from '../services/profileService'
import { uploadAvatar } from '../services/avatarService'

export interface OnboardingInput {
  name: string
  startingWeightKg: number
  goalWeightKg: number
  avatarFile?: File | null
}

export function useOnboarding() {
  const router = useRouter()
  const route = useRoute()
  const authStore = useAuthStore()
  const profileStore = useProfileStore()

  async function completeOnboarding(input: OnboardingInput) {
    const userId = authStore.user?.id

    if (!userId) {
      throw new Error('You must be signed in to complete onboarding.')
    }

    let avatarUrl: string | undefined

    if (input.avatarFile) {
      avatarUrl = await uploadAvatar(userId, input.avatarFile)
    }

    const profile = await completeProfile({
      id: userId,
      name: input.name,
      startingWeightKg: input.startingWeightKg,
      goalWeightKg: input.goalWeightKg,
      avatarUrl
    })

    profileStore.setProfile(profile)
    // e.g. back to the /join/:code invite link that started the signup
    await router.push(safeRedirect(route.query.redirect) ?? '/dashboard')
  }

  return { completeOnboarding }
}
