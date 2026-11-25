import type { NavigationGuardNext, RouteLocationNormalized } from 'vue-router'
import { isProfileComplete } from '../utils/profile'
import { safeRedirect } from '../utils/redirect'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'

// The original destination (e.g. an invite link) rides along in
// `?redirect=` through login -> onboarding, so it isn't lost on the way.
// The dashboard is the default landing page, so it's never carried.
function carry(to: RouteLocationNormalized): { redirect?: string } {
  return to.name === 'dashboard' ? {} : { redirect: to.fullPath }
}

export async function authGuard(
  to: RouteLocationNormalized,
  _from: RouteLocationNormalized,
  next: NavigationGuardNext
) {
  const authStore = useAuthStore()
  const isAuthRoute = to.name === 'login' || to.name === 'signup'

  if (to.meta.requiresAuth !== true) {
    if (isAuthRoute && authStore.isAuthenticated) {
      next(safeRedirect(to.query.redirect) ?? { name: 'dashboard' })
      return
    }
    next()
    return
  }

  if (!authStore.isAuthenticated || !authStore.user) {
    next({ name: 'login', query: carry(to) })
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
      next({ name: 'onboarding', query: carry(to) })
      return
    }

    if (to.name === 'onboarding' && hasCompletedOnboarding) {
      next(safeRedirect(to.query.redirect) ?? { name: 'dashboard' })
      return
    }
  }

  next()
}
