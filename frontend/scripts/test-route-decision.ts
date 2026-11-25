// Unit tests for the state-based routing rules (src/router/routeDecision.ts).
//
//   cd frontend && npm run test:routes
import { decideRoute, type RouteTarget, type UserFacts } from '../src/router/routeDecision'

const APP = { requiresAuth: true, requiresProfile: true, requiresPaired: true }
const route = (name: string, path: string, meta: RouteTarget['meta'] = {}, query: Record<string, string> = {}): RouteTarget => ({
  name,
  fullPath: path,
  meta,
  query
})

const login = route('login', '/login')
const signup = route('signup', '/signup')
const onboarding = route('onboarding', '/onboarding', { requiresAuth: true })
const pairing = route('pairing', '/pair', { requiresAuth: true, requiresProfile: true })
const join = route('join', '/join/K7MQ2XPA', { requiresAuth: true, requiresProfile: true })
const home = route('home', '/home', APP)
const roundTab = route('round', '/round', APP)
const checkIn = route('check-in', '/check-in', APP)
const profile = route('profile', '/profile', APP)

const loggedOut: UserFacts = { authenticated: false }
const fresh: UserFacts = { authenticated: true, onboarded: false }
const solo: UserFacts = { authenticated: true, onboarded: true, pairing: 'none' }
const waiting: UserFacts = { authenticated: true, onboarded: true, pairing: 'waiting' }
const paired: UserFacts = { authenticated: true, onboarded: true, pairing: 'paired' }

let failed = 0
function expect(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'} - ${label}${ok ? '' : ` :: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`}`)
}

// Logged out
expect('Logged out: login page opens', decideRoute(login, loggedOut), true)
expect('Logged out: Home -> login (no redirect carried for Home)', decideRoute(home, loggedOut), { name: 'login', query: {} })
expect('Logged out: Round tab -> login, remembering /round', decideRoute(roundTab, loggedOut), { name: 'login', query: { redirect: '/round' } })
expect('Logged out: invite link -> login, remembering the link', decideRoute(join, loggedOut), { name: 'login', query: { redirect: '/join/K7MQ2XPA' } })

// Logged in, visiting login/signup
expect('Logged in: login -> Home', decideRoute(login, paired), { name: 'home' })
expect('Logged in: signup -> Home', decideRoute(signup, paired), { name: 'home' })
expect('Logged in: login?redirect=/join/X -> the invite', decideRoute(route('login', '/login', {}, { redirect: '/join/X' }), paired), '/join/X')
expect('Logged in: unsafe redirect ignored', decideRoute(route('login', '/login', {}, { redirect: '//evil.com' }), paired), { name: 'home' })

// Not onboarded
expect('New user: Home -> onboarding', decideRoute(home, fresh), { name: 'onboarding', query: {} })
expect('New user: pairing -> onboarding (carrying it)', decideRoute(pairing, fresh), { name: 'onboarding', query: { redirect: '/pair' } })
expect('New user: invite link -> onboarding (carrying it)', decideRoute(join, fresh), { name: 'onboarding', query: { redirect: '/join/K7MQ2XPA' } })
expect('New user: onboarding opens', decideRoute(onboarding, fresh), true)
expect('Onboarded: onboarding -> Home', decideRoute(onboarding, paired), { name: 'home' })
expect('Onboarded: onboarding?redirect=/join/X -> the invite', decideRoute(route('onboarding', '/onboarding', { requiresAuth: true }, { redirect: '/join/X' }), solo), '/join/X')

// Not paired
for (const [label, facts] of [['No couple', solo], ['Waiting for partner', waiting]] as const) {
  expect(`${label}: Home -> pairing`, decideRoute(home, facts), { name: 'pairing' })
  expect(`${label}: Round -> pairing`, decideRoute(roundTab, facts), { name: 'pairing' })
  expect(`${label}: Check-in -> pairing`, decideRoute(checkIn, facts), { name: 'pairing' })
  expect(`${label}: Profile -> pairing`, decideRoute(profile, facts), { name: 'pairing' })
  expect(`${label}: pairing opens`, decideRoute(pairing, facts), true)
  expect(`${label}: invite link opens`, decideRoute(join, facts), true)
}

// Paired
expect('Paired: Home opens', decideRoute(home, paired), true)
expect('Paired: Round opens', decideRoute(roundTab, paired), true)
expect('Paired: Check-in opens', decideRoute(checkIn, paired), true)
expect('Paired: Profile opens', decideRoute(profile, paired), true)
expect('Paired: pairing -> Home (no dead end)', decideRoute(pairing, paired), { name: 'home' })
expect('Paired: old invite link -> Home', decideRoute(join, paired), { name: 'home' })

console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exitCode = failed ? 1 : 0
