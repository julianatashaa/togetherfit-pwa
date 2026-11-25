// Where should a navigation go, given who the user is? Pure: no stores, no
// network -- the guard gathers the facts and this decides, so the rules can
// be unit-tested (scripts/test-route-decision.ts).
//
//   not logged in  -> login (carrying ?redirect=)
//   no profile     -> onboarding
//   not paired     -> pairing (create invite / join / waiting)
//   paired         -> the tabbed app
import { safeRedirect } from '../utils/redirect'

export type PairingState = 'none' | 'waiting' | 'paired'

export interface RouteTarget {
  name?: string | symbol | null
  fullPath: string
  query: Record<string, unknown>
  meta: { requiresAuth?: boolean; requiresProfile?: boolean; requiresPaired?: boolean }
}

export interface UserFacts {
  authenticated: boolean
  // Only needed (and only fetched) for routes that ask for them.
  onboarded?: boolean
  pairing?: PairingState
}

// `true` = let it through; otherwise where to go instead.
export type Decision = true | string | { name: string; query?: Record<string, string> }

// Home is the default landing page, so it's never carried as a redirect.
function carry(to: RouteTarget): Record<string, string> {
  return to.name === 'home' ? {} : { redirect: to.fullPath }
}

export const needsProfileFacts = (to: RouteTarget) => to.meta.requiresAuth === true
export const needsPairingFacts = (to: RouteTarget) =>
  to.meta.requiresPaired === true || to.name === 'pairing' || to.name === 'join'

export function decideRoute(to: RouteTarget, user: UserFacts): Decision {
  const isAuthRoute = to.name === 'login' || to.name === 'signup'

  if (to.meta.requiresAuth !== true) {
    if (isAuthRoute && user.authenticated) return safeRedirect(to.query.redirect) ?? { name: 'home' }
    return true
  }

  if (!user.authenticated) return { name: 'login', query: carry(to) }

  if (to.name === 'onboarding') {
    return user.onboarded ? safeRedirect(to.query.redirect) ?? { name: 'home' } : true
  }

  if (to.meta.requiresProfile === true && !user.onboarded) {
    return { name: 'onboarding', query: carry(to) }
  }

  const isPairingRoute = to.name === 'pairing' || to.name === 'join'
  if (to.meta.requiresPaired === true && user.pairing !== 'paired') return { name: 'pairing' }
  if (isPairingRoute && user.pairing === 'paired') return { name: 'home' }

  return true
}
