import type { NavigationGuardNext, RouteLocationNormalized } from 'vue-router'
import { isProfileComplete } from '../utils/profile'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'
import { useCoupleStore } from '../stores/couple'
import { decideRoute, needsPairingFacts, needsProfileFacts, type UserFacts } from './routeDecision'

// Gathers the facts the route rules need (fetching profile / pairing state
// only when the target route asks for them), then lets decideRoute()
// decide. The rules themselves live in routeDecision.ts.
export async function authGuard(
  to: RouteLocationNormalized,
  _from: RouteLocationNormalized,
  next: NavigationGuardNext
) {
  const authStore = useAuthStore()
  const facts: UserFacts = { authenticated: authStore.isAuthenticated && !!authStore.user }

  if (facts.authenticated && authStore.user && needsProfileFacts(to)) {
    const profileStore = useProfileStore()
    if (!profileStore.loaded) await profileStore.loadProfile(authStore.user.id)
    facts.onboarded = isProfileComplete(profileStore.profile)

    if (facts.onboarded && needsPairingFacts(to)) {
      const coupleStore = useCoupleStore()
      facts.pairing = coupleStore.loaded ? coupleStore.state : await coupleStore.load(authStore.user.id)
    }
  }

  const decision = decideRoute(to, facts)
  if (decision === true) next()
  else next(decision)
}
