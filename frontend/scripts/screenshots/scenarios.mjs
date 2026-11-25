// Made-up data for each app state the screenshots show. Julia (you) and
// Hann (partner). The clock is frozen at NOW (Wed 2 Dec 2026, 11:00 MYT), so
// countdowns read the same every run.

export const NOW = '2026-12-02T03:00:00.000Z'

const ME = 'aaaaaaaa-0000-4000-8000-000000000001'
const PARTNER = 'aaaaaaaa-0000-4000-8000-000000000002'
const COUPLE = 'cccccccc-0000-4000-8000-000000000001'
const ROUND = 'dddddddd-0000-4000-8000-000000000001'
const PREV_ROUND = 'dddddddd-0000-4000-8000-000000000000'

export const USER = {
  id: ME,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'julia@example.com',
  app_metadata: { provider: 'email' },
  user_metadata: {},
  created_at: '2026-11-01T02:00:00.000Z'
}

const profile = (id, name, start, goal, onboarded = true) => ({
  id,
  name: onboarded ? name : '',
  avatar_url: null,
  starting_weight_kg: onboarded ? start : null,
  goal_weight_kg: onboarded ? goal : null,
  created_at: '2026-11-01T02:00:00.000Z'
})

const ACHIEVEMENTS = [
  { code: 'first_week', name: 'First round completed together', icon: 'flag' },
  { code: '5kg_lost', name: '5kg lost', icon: 'monitor_weight' },
  { code: '10_checkins', name: '10 rounds passed together', icon: 'verified' }
]

// Weekly round: agreed Wed 25 Nov 15:00 MYT, check-in opens Wed 2 Dec 00:00,
// ends Wed 2 Dec 23:59:59 MYT.
const ACTIVE_TIMES = {
  starts_at: '2026-11-25T07:00:00.000Z',
  ends_at: '2026-12-02T15:59:59.000Z',
  checkin_opens_at: '2026-12-01T16:00:00.000Z'
}

function baseTables({ onboarded = true, couple = 'paired' } = {}) {
  const members =
    couple === 'none'
      ? []
      : couple === 'waiting'
        ? [{ couple_id: COUPLE, user_id: ME }]
        : [
            { couple_id: COUPLE, user_id: ME },
            { couple_id: COUPLE, user_id: PARTNER }
          ]

  return {
    profiles: [profile(ME, 'Julia', 80, 70, onboarded), ...(couple === 'paired' ? [profile(PARTNER, 'Hann', 72, 65)] : [])],
    couple_members: members,
    couples: couple === 'none' ? [] : [{ id: COUPLE, timezone: 'Asia/Kuala_Lumpur', name: null }],
    couple_invites: [],
    rounds: [],
    round_partners: [],
    round_weigh_ins: [],
    weigh_in_timeline: [
      { user_id: ME, weighed_at: '2026-11-01T02:00:00.000Z', weight_kg: 80, kind: 'onboarding', round_id: null },
      ...(couple === 'paired'
        ? [{ user_id: PARTNER, weighed_at: '2026-11-01T02:00:00.000Z', weight_kg: 72, kind: 'onboarding', round_id: null }]
        : [])
    ],
    achievements: ACHIEVEMENTS,
    user_achievements: []
  }
}

function rpcFor(tables) {
  return {
    evaluate_my_rounds: () => 0,
    my_latest_weigh_in: ({ p_before } = {}) => {
      const before = p_before ?? NOW
      const mine = tables.weigh_in_timeline
        .filter((t) => t.user_id === ME && t.kind !== 'onboarding' && t.weighed_at < before)
        .sort((a, b) => (a.weighed_at < b.weighed_at ? 1 : -1))
      return mine.slice(0, 1).map((t) => ({ weight_kg: t.weight_kg, weighed_at: t.weighed_at }))
    }
  }
}

function round(overrides) {
  return {
    id: ROUND,
    couple_id: COUPLE,
    challenge_id: 'eeeeeeee-0000-4000-8000-000000000001',
    period: 'weekly',
    target_kg: 0.5,
    denda: 'Treat to a meal',
    status: 'active',
    proposed_by: ME,
    version: 1,
    starts_at: null,
    ends_at: null,
    checkin_opens_at: null,
    evaluated_at: null,
    created_at: '2026-11-25T06:00:00.000Z',
    ...overrides
  }
}

// A finished, passed earlier round so the record card isn't all zeros.
function withHistory(t) {
  t.rounds.push(
    round({
      id: PREV_ROUND,
      status: 'passed',
      starts_at: '2026-11-11T07:00:00.000Z',
      ends_at: '2026-11-18T15:59:59.000Z',
      checkin_opens_at: '2026-11-17T16:00:00.000Z',
      evaluated_at: '2026-11-18T16:05:00.000Z',
      created_at: '2026-11-11T06:00:00.000Z'
    })
  )
  t.user_achievements.push(
    { user_id: ME, achievement_code: 'first_week', unlocked_at: '2026-11-18T16:05:00.000Z' },
    { user_id: PARTNER, achievement_code: 'first_week', unlocked_at: '2026-11-18T16:05:00.000Z' }
  )
  t.weigh_in_timeline.push(
    { user_id: ME, weighed_at: '2026-11-18T01:00:00.000Z', weight_kg: 79.3, kind: 'round_end', round_id: PREV_ROUND },
    { user_id: PARTNER, weighed_at: '2026-11-18T02:00:00.000Z', weight_kg: 71.4, kind: 'round_end', round_id: PREV_ROUND }
  )
  return t
}

function activeRound(t, { meEnd = null, partnerEnd = null } = {}) {
  t.rounds.push(round({ ...ACTIVE_TIMES, status: 'active', proposed_by: PARTNER }))
  t.round_partners.push(
    { round_id: ROUND, user_id: ME, agreed_at: ACTIVE_TIMES.starts_at, denda_done_at: null, result: null },
    { round_id: ROUND, user_id: PARTNER, agreed_at: '2026-11-25T06:00:00.000Z', denda_done_at: null, result: null }
  )
  t.round_weigh_ins.push(
    { round_id: ROUND, user_id: ME, kind: 'start', weight_kg: 79.3, source: 'reused', weighed_at: '2026-11-18T01:00:00.000Z' },
    { round_id: ROUND, user_id: PARTNER, kind: 'start', weight_kg: 71.4, source: 'reused', weighed_at: '2026-11-18T02:00:00.000Z' }
  )
  if (partnerEnd) {
    t.round_weigh_ins.push({ round_id: ROUND, user_id: PARTNER, kind: 'end', weight_kg: partnerEnd, source: 'entered', weighed_at: '2026-12-02T00:30:00.000Z' })
    t.weigh_in_timeline.push({ user_id: PARTNER, weighed_at: '2026-12-02T00:30:00.000Z', weight_kg: partnerEnd, kind: 'round_end', round_id: ROUND })
  }
  if (meEnd) {
    t.round_weigh_ins.push({ round_id: ROUND, user_id: ME, kind: 'end', weight_kg: meEnd, source: 'entered', weighed_at: '2026-12-02T01:30:00.000Z' })
    t.weigh_in_timeline.push({ user_id: ME, weighed_at: '2026-12-02T01:30:00.000Z', weight_kg: meEnd, kind: 'round_end', round_id: ROUND })
  }
  return t
}

function make(name, path, { signedIn = true, tables, waitFor }) {
  const t = tables ?? baseTables()
  return { name, path, signedIn, tables: t, rpc: rpcFor(t), user: USER, waitFor }
}

export function scenarios() {
  return [
    make('01-login', '/login', { signedIn: false, waitFor: 'text=Welcome back' }),
    make('02-signup', '/signup', { signedIn: false, waitFor: 'text=Sign up' }),
    make('03-onboarding', '/onboarding', { tables: baseTables({ onboarded: false, couple: 'none' }), waitFor: 'text=Set up your profile' }),
    make('04-pair-start', '/pair', { tables: baseTables({ couple: 'none' }), waitFor: 'text=Pair with your partner' }),
    make('05-pair-waiting', '/pair', {
      tables: (() => {
        const t = baseTables({ couple: 'waiting' })
        t.couple_invites.push({ code: 'K7MQ2XPA', expires_at: '2026-12-04T03:00:00.000Z', used_by: null, created_by: ME, created_at: NOW })
        return t
      })(),
      waitFor: 'text=Waiting for your partner'
    }),
    make('06-home-no-round', '/home', { waitFor: 'text=No round yet' }),
    make('07-round-propose', '/round', { waitFor: 'text=Set up the next round' }),
    make('08-round-review', '/round', {
      tables: (() => {
        const t = withHistory(baseTables())
        t.rounds.push(round({ status: 'proposed', proposed_by: PARTNER, created_at: '2026-12-02T02:00:00.000Z' }))
        t.round_partners.push(
          { round_id: ROUND, user_id: PARTNER, agreed_at: '2026-12-02T02:00:00.000Z', denda_done_at: null, result: null },
          { round_id: ROUND, user_id: ME, agreed_at: null, denda_done_at: null, result: null }
        )
        return t
      })(),
      waitFor: 'text=Hann proposed a round'
    }),
    make('09-home-checkin-open', '/home', {
      tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.8 }),
      waitFor: 'text=This round'
    }),
    make('10-round-active', '/round', {
      tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.8 }),
      waitFor: 'text=Round in progress'
    }),
    make('11-check-in', '/check-in', {
      tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.8 }),
      waitFor: 'text=End-of-round check-in'
    }),
    make('12-round-result-failed', '/round', {
      tables: (() => {
        const t = activeRound(withHistory(baseTables()), { meEnd: 79.1, partnerEnd: 70.8 })
        const r = t.rounds.find((x) => x.id === ROUND)
        Object.assign(r, { status: 'failed', evaluated_at: '2026-12-02T16:00:30.000Z' })
        t.round_partners.find((p) => p.user_id === ME).result = 'failed'
        Object.assign(t.round_partners.find((p) => p.user_id === PARTNER), { result: 'passed', denda_done_at: '2026-12-02T02:30:00.000Z' })
        return t
      })(),
      waitFor: 'text=You both owe the penalty'
    }),
    make('13-home-failed', '/home', {
      tables: (() => {
        const t = activeRound(withHistory(baseTables()), { meEnd: 79.1, partnerEnd: 70.8 })
        Object.assign(t.rounds.find((x) => x.id === ROUND), { status: 'failed', evaluated_at: '2026-12-02T16:00:30.000Z' })
        t.round_partners.find((p) => p.user_id === ME).result = 'failed'
        t.round_partners.find((p) => p.user_id === PARTNER).result = 'passed'
        return t
      })(),
      waitFor: 'text=Round failed'
    }),
    make('14-history', '/history', { tables: withHistory(baseTables()), waitFor: 'text=Your story together' }),
    make('15-profile', '/profile', { tables: withHistory(baseTables()), waitFor: 'text=Couple time zone' })
  ]
}
