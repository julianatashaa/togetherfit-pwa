// Made-up data for each app state the screenshots show. Julia (you) and
// Hann (partner). The clock is frozen per scenario (default NOW: Wed 2 Dec
// 2026, 11:00 MYT, during a weekly round's check-in window).

export const NOW = '2026-12-02T03:00:00.000Z'
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const BEFORE_WINDOW = '2026-11-28T03:00:00.000Z' // Sat 28 Nov, mid-round
const AFTER_END = '2026-12-03T01:00:00.000Z' // Thu 3 Dec, round closed

const ME = 'aaaaaaaa-0000-4000-8000-000000000001'
const PARTNER = 'aaaaaaaa-0000-4000-8000-000000000002'
const COUPLE = 'cccccccc-0000-4000-8000-000000000001'
const ROUND = 'dddddddd-0000-4000-8000-000000000003'
const R1 = 'dddddddd-0000-4000-8000-000000000001'
const R2 = 'dddddddd-0000-4000-8000-000000000002'

// A stand-in "photo" for Hann (embedded, so nothing is fetched).
const HANN_PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ad7cf"/><stop offset="1" stop-color="#1f7f74"/></linearGradient></defs><rect width="80" height="80" fill="url(#g)"/><circle cx="40" cy="32" r="14" fill="#fde2cf"/><path d="M14 80c2-16 13-24 26-24s24 8 26 24z" fill="#2b2333"/><path d="M26 30c0-10 6-16 14-16s14 6 14 16c-4-6-9-8-14-8s-10 2-14 8z" fill="#3b2a22"/></svg>`
  )

export const USER = {
  id: ME,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'julia@example.com',
  app_metadata: { provider: 'email' },
  user_metadata: {},
  created_at: '2026-11-01T02:00:00.000Z'
}

const profile = (id, name, start, goal, { onboarded = true, photo = null } = {}) => ({
  id,
  name: onboarded ? name : '',
  avatar_url: photo,
  starting_weight_kg: onboarded ? start : null,
  goal_weight_kg: onboarded ? goal : null,
  created_at: '2026-11-01T02:00:00.000Z'
})

const ACHIEVEMENTS = [
  { code: 'first_week', name: 'First round completed together', description: 'Finish your first round with both of you checking in.', icon: 'flag' },
  { code: '5kg_lost', name: '5kg lost', description: 'Lose 5 kg from your onboarding weight.', icon: 'monitor_weight' },
  { code: '10_checkins', name: '10 rounds passed together', description: 'Pass 10 rounds as a team.', icon: 'verified' }
]

// The running weekly round: agreed Wed 25 Nov 15:00 MYT, check-in opens
// Wed 2 Dec 00:00, ends Wed 2 Dec 23:59:59 MYT.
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
    profiles: [
      profile(ME, 'Julia', 80, 70, { onboarded }),
      ...(couple === 'paired' ? [profile(PARTNER, 'Hann', 72, 65, { photo: HANN_PHOTO })] : [])
    ],
    couple_members: members,
    couples: couple === 'none' ? [] : [{ id: COUPLE, timezone: 'Asia/Kuala_Lumpur', name: null }],
    couple_invites: [],
    rounds: [],
    round_partners: [],
    round_weigh_ins: [],
    round_penalty_changes: [],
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

function rpcFor(tables, now) {
  return {
    evaluate_my_rounds: () => 0,
    my_latest_weigh_in: ({ p_before } = {}) => {
      const before = p_before ?? now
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
    proposed_by: PARTNER,
    version: 1,
    starts_at: null,
    ends_at: null,
    checkin_opens_at: null,
    evaluated_at: null,
    created_at: '2026-11-25T06:00:00.000Z',
    penalty_edits_used: 0,
    ...overrides
  }
}

function addFinished(t, id, { status, start, end, myW, hannW, penaltyDone = [] }) {
  t.rounds.push(
    round({
      id,
      status,
      starts_at: start,
      ends_at: end,
      checkin_opens_at: end,
      evaluated_at: end,
      created_at: start,
      denda: status === 'failed' ? '30-minute walk' : 'Treat to a meal'
    })
  )
  const res = (a, b) => (a[0] - a[1] >= 0.5 ? 'passed' : 'failed')
  t.round_partners.push(
    { round_id: id, user_id: ME, agreed_at: start, denda_done_at: penaltyDone.includes(ME) ? end : null, result: res(myW) },
    { round_id: id, user_id: PARTNER, agreed_at: start, denda_done_at: penaltyDone.includes(PARTNER) ? end : null, result: res(hannW) }
  )
  t.round_weigh_ins.push(
    { round_id: id, user_id: ME, kind: 'start', weight_kg: myW[0], source: 'entered', weighed_at: start },
    { round_id: id, user_id: PARTNER, kind: 'start', weight_kg: hannW[0], source: 'entered', weighed_at: start },
    { round_id: id, user_id: ME, kind: 'end', weight_kg: myW[1], source: 'entered', weighed_at: end },
    { round_id: id, user_id: PARTNER, kind: 'end', weight_kg: hannW[1], source: 'entered', weighed_at: end }
  )
  t.weigh_in_timeline.push(
    { user_id: ME, weighed_at: start, weight_kg: myW[0], kind: 'round_start', round_id: id },
    { user_id: PARTNER, weighed_at: start, weight_kg: hannW[0], kind: 'round_start', round_id: id },
    { user_id: ME, weighed_at: end, weight_kg: myW[1], kind: 'round_end', round_id: id },
    { user_id: PARTNER, weighed_at: end, weight_kg: hannW[1], kind: 'round_end', round_id: id }
  )
}

// Two finished rounds before the current one: one passed, one failed.
function withHistory(t) {
  addFinished(t, R1, { status: 'passed', start: '2026-11-04T07:00:00.000Z', end: '2026-11-11T15:59:59.000Z', myW: [80.0, 79.4], hannW: [72.0, 71.4] })
  addFinished(t, R2, {
    status: 'failed',
    start: '2026-11-11T16:30:00.000Z',
    end: '2026-11-18T15:59:59.000Z',
    myW: [79.4, 79.3],
    hannW: [71.4, 70.9],
    penaltyDone: [ME, PARTNER]
  })
  t.user_achievements.push(
    { user_id: ME, achievement_code: 'first_week', unlocked_at: '2026-11-11T16:00:10.000Z' },
    { user_id: PARTNER, achievement_code: 'first_week', unlocked_at: '2026-11-11T16:00:10.000Z' }
  )
  return t
}

function activeRound(t, { myStart = 79.3, partnerStart = 70.9, meEnd = null, partnerEnd = null } = {}) {
  t.rounds.push(round({ ...ACTIVE_TIMES, status: 'active' }))
  t.round_partners.push(
    { round_id: ROUND, user_id: ME, agreed_at: ACTIVE_TIMES.starts_at, denda_done_at: null, result: null },
    { round_id: ROUND, user_id: PARTNER, agreed_at: '2026-11-25T06:00:00.000Z', denda_done_at: null, result: null }
  )
  if (myStart != null) t.round_weigh_ins.push({ round_id: ROUND, user_id: ME, kind: 'start', weight_kg: myStart, source: 'reused', weighed_at: '2026-11-18T15:59:59.000Z' })
  if (partnerStart != null) t.round_weigh_ins.push({ round_id: ROUND, user_id: PARTNER, kind: 'start', weight_kg: partnerStart, source: 'reused', weighed_at: '2026-11-18T15:59:59.000Z' })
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

function closed(t, status, { myResult, hannResult, hannPenaltyDone = false } = {}) {
  const r = t.rounds.find((x) => x.id === ROUND)
  Object.assign(r, { status, evaluated_at: '2026-12-02T16:00:30.000Z' })
  const mine = (u) => t.round_partners.find((p) => p.round_id === ROUND && p.user_id === u)
  mine(ME).result = myResult
  Object.assign(mine(PARTNER), {
    result: hannResult,
    denda_done_at: hannPenaltyDone ? '2026-12-03T00:30:00.000Z' : null
  })
  if (status === 'passed') {
    t.user_achievements.push({ user_id: ME, achievement_code: '5kg_lost', unlocked_at: '2026-12-02T01:30:00.000Z' })
  }
  return t
}

function proposed(t, by) {
  t.rounds.push(round({ status: 'proposed', proposed_by: by, created_at: '2026-12-02T02:00:00.000Z' }))
  const other = by === ME ? PARTNER : ME
  t.round_partners.push(
    { round_id: ROUND, user_id: by, agreed_at: '2026-12-02T02:00:00.000Z', denda_done_at: null, result: null },
    { round_id: ROUND, user_id: other, agreed_at: null, denda_done_at: null, result: null }
  )
  return t
}

// Penalty edits (023). Each edit: [by, old, new, status, createdAt, respondedBy?]
function withPenaltyEdits(t, roundId, edits, { denda } = {}) {
  const r = t.rounds.find((x) => x.id === roundId)
  edits.forEach(([by, oldD, newD, status, at, respondedBy], i) => {
    t.round_penalty_changes.push({
      id: `ffffffff-0000-4000-8000-00000000000${i + 1}`,
      round_id: roundId,
      couple_id: COUPLE,
      edit_number: i + 1,
      stage: status === 'applied' ? 'proposal' : 'round',
      requested_by: by,
      old_denda: oldD,
      new_denda: newD,
      status,
      responded_by: respondedBy ?? null,
      created_at: at,
      resolved_at: status === 'pending' ? null : at
    })
  })
  r.penalty_edits_used = edits.length
  r.version = 1 + edits.length
  if (denda) r.denda = denda
  return t
}

const THREE_PROPOSAL_EDITS = [
  [PARTNER, '30-minute walk', 'Do the dishes for a week', 'applied', '2026-12-02T01:20:00.000Z'],
  [ME, 'Do the dishes for a week', '15-minute massage', 'applied', '2026-12-02T01:40:00.000Z'],
  [PARTNER, '15-minute massage', 'Treat to a meal', 'applied', '2026-12-02T02:00:00.000Z']
]
const ONE_PROPOSAL_EDIT = [[ME, '30-minute walk', 'Treat to a meal', 'applied', '2026-12-02T01:40:00.000Z']]
const PARTNER_PENDING = [[PARTNER, 'Treat to a meal', 'Cook dinner on Sunday', 'pending', '2026-11-27T12:30:00.000Z']]

function make(name, path, { signedIn = true, tables, waitFor, now = NOW, actions, storage, delayPaths, failPaths, userAgent, offline, installPrompt }) {
  const t = tables ?? baseTables()
  return { name, path, signedIn, tables: t, rpc: rpcFor(t, now), user: USER, waitFor, now, actions, storage, delayPaths, failPaths, userAgent, offline, installPrompt }
}

const SEEN = { [`tf-result-seen-${ROUND}`]: '1' }

export function scenarios() {
  return [
    make('01-login', '/login', { signedIn: false, waitFor: 'text=Welcome back' }),
    make('02-signup', '/signup', { signedIn: false, waitFor: 'text=Sign up' }),
    make('03-onboarding-name', '/onboarding', { tables: baseTables({ onboarded: false, couple: 'none' }), waitFor: 'text=What should we call you' }),
    make('04-onboarding-weights', '/onboarding', {
      tables: baseTables({ onboarded: false, couple: 'none' }),
      actions: async (page) => {
        await page.getByLabel('Your name').fill('Julia')
        await page.getByRole('button', { name: 'Next' }).click()
      },
      waitFor: 'text=Where are you starting'
    }),
    make('05-pair-start', '/pair', { tables: baseTables({ couple: 'none' }), waitFor: 'text=Pair with your partner' }),
    make('06-pair-waiting', '/pair', {
      tables: (() => {
        const t = baseTables({ couple: 'waiting' })
        t.couple_invites.push({ code: 'K7MQ2XPA', expires_at: '2026-12-04T03:00:00.000Z', used_by: null, created_by: ME, created_at: NOW })
        return t
      })(),
      waitFor: 'text=Waiting for your partner'
    }),
    make('07-home-first-round', '/home', { waitFor: 'text=Ready for your first round?' }),
    make('08-round-propose', '/round', { waitFor: 'text=Set up the next round' }),
    make('09-home-waiting-agree', '/home', { tables: proposed(withHistory(baseTables()), ME), waitFor: 'text=Waiting for Hann to agree' }),
    make('10-round-review', '/round', { tables: proposed(withHistory(baseTables()), PARTNER), waitFor: 'text=Hann proposed a round' }),
    make('11-round-agree-dialog', '/round', {
      tables: proposed(withHistory(baseTables()), PARTNER),
      actions: async (page) => {
        await page.getByRole('button', { name: 'Agree', exact: true }).click()
      },
      waitFor: 'text=Agree and start the round'
    }),
    make('12-home-start-weight', '/home', {
      tables: activeRound(withHistory(baseTables()), { myStart: null }),
      now: BEFORE_WINDOW,
      waitFor: 'text=Log your starting weight'
    }),
    make('13-home-countdown', '/home', { tables: activeRound(withHistory(baseTables())), now: BEFORE_WINDOW, waitFor: 'text=Keep going, you two' }),
    make('14-round-active', '/round', { tables: activeRound(withHistory(baseTables())), now: BEFORE_WINDOW, waitFor: 'text=Round in progress' }),
    make('15-home-checkin-open', '/home', { tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.3 }), waitFor: 'text=Time to weigh in' }),
    make('16-check-in', '/check-in', { tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.3 }), waitFor: 'text=Time to weigh in' }),
    make('17-check-in-done', '/check-in', { tables: activeRound(withHistory(baseTables()), { meEnd: 74.9, partnerEnd: 70.3 }), waitFor: 'text=Target reached!' }),
    make('18-home-waiting-partner', '/home', { tables: activeRound(withHistory(baseTables()), { meEnd: 74.9 }), waitFor: 'text=Waiting for Hann' }),
    make('19-result-passed', '/round', {
      tables: closed(activeRound(withHistory(baseTables()), { meEnd: 74.9, partnerEnd: 70.3 }), 'passed', { myResult: 'passed', hannResult: 'passed' }),
      now: AFTER_END,
      waitFor: 'text=You both made it!'
    }),
    make('20-result-failed', '/round', {
      tables: closed(activeRound(withHistory(baseTables()), { meEnd: 79.1, partnerEnd: 70.3 }), 'failed', { myResult: 'failed', hannResult: 'passed', hannPenaltyDone: true }),
      now: AFTER_END,
      waitFor: 'text=You both owe the penalty'
    }),
    make('21-home-penalty-owed', '/home', {
      tables: closed(activeRound(withHistory(baseTables()), { meEnd: 79.1, partnerEnd: 70.3 }), 'failed', { myResult: 'failed', hannResult: 'passed' }),
      now: AFTER_END,
      storage: SEEN,
      waitFor: "text=I've done my penalty"
    }),
    make('22-history', '/history', {
      tables: activeRound(withHistory(baseTables()), { meEnd: 79.1, partnerEnd: 70.3 }),
      waitFor: 'text=Weight over time'
    }),
    make('23-profile', '/profile', { tables: withHistory(baseTables()), waitFor: 'text=Couple time zone' }),
    make('24-profile-edit', '/profile/edit', { tables: withHistory(baseTables()), waitFor: 'text=Save changes' }),
    make('25-achievements', '/achievements', {
      tables: closed(activeRound(withHistory(baseTables()), { meEnd: 74.9, partnerEnd: 70.3 }), 'passed', { myResult: 'passed', hannResult: 'passed' }),
      storage: SEEN,
      waitFor: 'text=unlocked'
    }),
    make('26-home-loading', '/home', { delayPaths: ['rpc/evaluate_my_rounds'], waitFor: '[aria-label="Loading your home screen"]' }),
    make('27-home-error', '/home', { failPaths: ['rpc/evaluate_my_rounds'], waitFor: "text=We couldn't load your home screen" }),

    // Phase D: installable app
    make('28-home-install-android', '/home', {
      tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.3 }),
      userAgent: ANDROID_UA,
      installPrompt: true,
      waitFor: 'text=Install TogetherFit'
    }),
    make('29-profile-install-row', '/profile', { tables: withHistory(baseTables()), userAgent: ANDROID_UA, installPrompt: true, waitFor: 'text=Install TogetherFit' }),
    make('30-home-install-iphone', '/home', {
      tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.3 }),
      userAgent: IPHONE_UA,
      waitFor: 'text=Show me how'
    }),
    make('31-iphone-guide', '/home', {
      tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.3 }),
      userAgent: IPHONE_UA,
      actions: async (page) => {
        await page.getByRole('button', { name: 'Show me how' }).click()
      },
      waitFor: 'text=Add TogetherFit to your Home Screen'
    }),
    make('32-offline-banner', '/home', { tables: activeRound(withHistory(baseTables()), { partnerEnd: 70.3 }), offline: true, waitFor: "text=You're offline" }),
    make('33-offline-page', '/offline.html', { signedIn: false, waitFor: "text=You're offline" }),

    // Penalty edit limit (023)
    make('34-round-propose-edits', '/round', { waitFor: 'text=Penalty edits left: 3 of 3' }),
    make('35-round-review-edits-left', '/round', {
      tables: withPenaltyEdits(proposed(withHistory(baseTables()), PARTNER), ROUND, ONE_PROPOSAL_EDIT),
      waitFor: 'text=Penalty edits left: 2 of 3'
    }),
    make('36-round-suggest-changes-form', '/round', {
      tables: withPenaltyEdits(proposed(withHistory(baseTables()), PARTNER), ROUND, ONE_PROPOSAL_EDIT),
      actions: async (page) => {
        await page.getByRole('button', { name: 'Suggest changes' }).click()
        await page.getByLabel('Penalty (if the team fails, you both do it)').fill('15-minute massage')
      },
      waitFor: 'text=Changing the penalty uses 1 edit'
    }),
    make('37-round-review-no-edits', '/round', {
      tables: withPenaltyEdits(proposed(withHistory(baseTables()), PARTNER), ROUND, THREE_PROPOSAL_EDITS),
      waitFor: 'text=Penalty edits left: 0 of 3'
    }),
    make('38-round-cancel-dialog', '/round', {
      tables: withPenaltyEdits(proposed(withHistory(baseTables()), PARTNER), ROUND, THREE_PROPOSAL_EDITS),
      actions: async (page) => {
        await page.getByRole('button', { name: 'Cancel proposal' }).click()
      },
      waitFor: 'text=Cancel this proposal?'
    }),
    make('39-round-active-change-penalty', '/round', {
      tables: activeRound(withHistory(baseTables())),
      now: BEFORE_WINDOW,
      waitFor: 'text=Change penalty'
    }),
    make('40-round-change-penalty-dialog', '/round', {
      tables: activeRound(withHistory(baseTables())),
      now: BEFORE_WINDOW,
      actions: async (page) => {
        await page.getByRole('button', { name: 'Change penalty' }).click()
        await page.getByLabel('New penalty').fill('Cook dinner on Sunday')
      },
      waitFor: 'text=Change the penalty'
    }),
    make('41-round-pending-for-me', '/round', {
      tables: withPenaltyEdits(activeRound(withHistory(baseTables())), ROUND, PARTNER_PENDING),
      now: BEFORE_WINDOW,
      waitFor: 'text=Hann wants to change the penalty to:'
    }),
    make('42-round-pending-mine', '/round', {
      tables: withPenaltyEdits(activeRound(withHistory(baseTables())), ROUND, [
        [ME, 'Treat to a meal', 'Cook dinner on Sunday', 'pending', '2026-11-27T12:30:00.000Z']
      ]),
      now: BEFORE_WINDOW,
      waitFor: 'text=Waiting for Hann to agree to:'
    }),
    make('43-round-no-edits-left', '/round', {
      tables: withPenaltyEdits(
        activeRound(withHistory(baseTables())),
        ROUND,
        [
          [PARTNER, 'Treat to a meal', 'Cook dinner on Sunday', 'declined', '2026-11-26T12:30:00.000Z', ME],
          [ME, 'Treat to a meal', '30-minute walk', 'agreed', '2026-11-27T02:10:00.000Z', PARTNER],
          [PARTNER, '30-minute walk', 'Do the dishes for a week', 'declined', '2026-11-27T13:00:00.000Z', ME]
        ],
        { denda: '30-minute walk' }
      ),
      now: BEFORE_WINDOW,
      waitFor: 'text=penalty edits for this round have been used'
    }),
    make('44-round-window-locked', '/round', {
      tables: withPenaltyEdits(activeRound(withHistory(baseTables()), { partnerEnd: 70.3 }), ROUND, [
        [PARTNER, 'Treat to a meal', 'Cook dinner on Sunday', 'expired', '2026-11-30T14:00:00.000Z']
      ]),
      waitFor: 'text=locked because the check-in window is open'
    }),
    make('45-home-penalty-change', '/home', {
      tables: withPenaltyEdits(activeRound(withHistory(baseTables())), ROUND, PARTNER_PENDING),
      now: BEFORE_WINDOW,
      waitFor: 'text=Hann wants to change the penalty'
    }),
    make('46-history-penalty-changes', '/history', {
      tables: (() => {
        const t = withHistory(baseTables())
        t.round_penalty_changes.push(
          { id: 'ffffffff-0000-4000-8000-000000000011', round_id: R2, couple_id: COUPLE, edit_number: 1, stage: 'proposal', requested_by: PARTNER, old_denda: 'Treat to a meal', new_denda: '30-minute walk', status: 'applied', responded_by: null, created_at: '2026-11-11T16:10:00.000Z', resolved_at: '2026-11-11T16:10:00.000Z' },
          { id: 'ffffffff-0000-4000-8000-000000000012', round_id: R2, couple_id: COUPLE, edit_number: 2, stage: 'round', requested_by: ME, old_denda: '30-minute walk', new_denda: 'Do the dishes for a week', status: 'declined', responded_by: PARTNER, created_at: '2026-11-14T03:00:00.000Z', resolved_at: '2026-11-14T05:00:00.000Z' }
        )
        t.rounds.find((r) => r.id === R2).penalty_edits_used = 2
        return t
      })(),
      waitFor: 'text=Penalty changes'
    }),

    // Withdraw request (024)
    make('47-round-withdraw-dialog', '/round', {
      tables: withPenaltyEdits(activeRound(withHistory(baseTables())), ROUND, [
        [ME, 'Treat to a meal', 'Cook dinner on Sunday', 'pending', '2026-11-27T12:30:00.000Z']
      ]),
      now: BEFORE_WINDOW,
      actions: async (page) => {
        await page.getByRole('button', { name: 'Withdraw request' }).click()
      },
      waitFor: 'text=Withdraw your request?'
    }),
    make('48-round-after-withdraw', '/round', {
      tables: withPenaltyEdits(activeRound(withHistory(baseTables())), ROUND, [
        [ME, 'Treat to a meal', 'Cook dinner on Sunday', 'withdrawn', '2026-11-27T12:30:00.000Z']
      ]),
      now: BEFORE_WINDOW,
      waitFor: 'text=withdrawn'
    })
  ]
}
