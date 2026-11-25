import { useRoute, useRouter } from 'vue-router'
import { safeRedirect } from '../utils/redirect'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'
import { completeProfile } from '../services/profileService'
import { uploadAvatar } from '../services/avatarService'
import { FriendlyError } from '../utils/friendlyError'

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
      throw new FriendlyError('You must be signed in to complete onboarding.')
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
  }

  // After the "You're all set" step: back to the invite link that started
  // the sign-up if there was one, otherwise on to pairing (the route guard
  // sends an already-paired user to Home).
  async function continueAfterOnboarding() {
    await router.push(safeRedirect(route.query.redirect) ?? { name: 'pairing' })
  }

  return { completeOnboarding, continueAfterOnboarding }
}
