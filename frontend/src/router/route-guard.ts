import type { NavigationGuardNext, RouteLocationNormalized } from 'vue-router'
import { isProfileComplete } from '../utils/profile'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'

export async function authGuard(
  to: RouteLocationNormalized,
  _from: RouteLocationNormalized,
  next: NavigationGuardNext
) {
  const authStore = useAuthStore()
  const isAuthRoute = to.name === 'login' || to.name === 'signup'

  if (to.meta.requiresAuth !== true) {
    if (isAuthRoute && authStore.isAuthenticated) {
      next({ name: 'dashboard' })
      return
    }
    next()
    return
  }

  if (!authStore.isAuthenticated || !authStore.user) {
    next({ name: 'login' })
    return
  }

  const needsProfileCheck = to.meta.requiresProfile === true || to.name === 'onboarding'

  if (needsProfileCheck) {
    const profileStore = useProfileStore()

    if (!profileStore.loaded) {
      await profileStore.loadProfile(authStore.user.id)
    }

    const hasCompletedOnboarding = isProfileComplete(profileStore.profile)

    if (to.meta.requiresProfile === true && !hasCompletedOnboarding) {
      next({ name: 'onboarding' })
      return
    }

    if (to.name === 'onboarding' && hasCompletedOnboarding) {
      next({ name: 'dashboard' })
      return
    }
  }

  next()
}
