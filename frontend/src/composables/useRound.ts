import { computed, ref } from 'vue'
import type { UserProfile } from '@shared/types/user'
import { useAuthStore } from '../stores/auth'
import { getMyCoupleMembership } from '../services/coupleService'
import { getProfiles } from '../services/profileService'
import {
  acceptRound,
  cancelRoundProposal,
  evaluateMyRounds,
  setPenaltyDone,
  findWeighIn,
  getLatestRound,
  getMyLatestWeighIn,
  isUsableFallback,
  proposeRound,
  recordStartWeight,
  requestPenaltyChange,
  respondPenaltyChange,
  withdrawPenaltyChange,
  updateRoundProposal,
  type Round,
  type RoundSettings,
  type WeighIn
} from '../services/roundService'
import { friendlyError, FriendlyError } from '../utils/friendlyError'

// What the Round page should show:
//  unpaired -- no partner yet, nothing to set up
//  result   -- the latest round has finished (passed/failed) and no new one
//              is being set up yet: show the outcome and the penalty
//  setup    -- no round being negotiated or running: propose one
//  waiting  -- I proposed (or last edited) it; partner still has to agree
//  review   -- partner proposed it; I can agree or suggest changes
//  active   -- both agreed, round is running
export type RoundView = 'unpaired' | 'result' | 'setup' | 'waiting' | 'review' | 'active'

export const DEFAULT_SETTINGS: RoundSettings = { period: 'weekly', targetKg: 0.5, penalty: '' }

export function useRound() {
  const authStore = useAuthStore()

  const loading = ref(true)
  const error = ref('')
  const actionError = ref('')
  const saving = ref(false)
  const coupleId = ref<string | null>(null)
  const partner = ref<UserProfile | null>(null)
  const latest = ref<Round | null>(null)
  // The user tapped "Change settings first" on the result screen.
  const settingUpNext = ref(false)
  // My most recent weigh-in (any source): prefills weight inputs.
  const myLatestWeighIn = ref<WeighIn | null>(null)
  // My latest weigh-in before the round started (for the 7-day fallback).
  const myWeighInBeforeStart = ref<WeighIn | null>(null)

  const myId = computed(() => authStore.user?.id ?? '')

  const openRound = computed(() =>
    latest.value && (latest.value.status === 'proposed' || latest.value.status === 'active') ? latest.value : null
  )

  const finishedRound = computed(() =>
    latest.value && (latest.value.status === 'passed' || latest.value.status === 'failed') ? latest.value : null
  )

  const view = computed<RoundView>(() => {
    if (!coupleId.value || !partner.value) return 'unpaired'
    const round = openRound.value
    if (!round) return finishedRound.value && !settingUpNext.value ? 'result' : 'setup'
    if (round.status === 'active') return 'active'
    return round.proposedBy === myId.value ? 'waiting' : 'review'
  })

  // Settings to prefill a new proposal with: the most recent round's, so
  // "same again" is one tap. Falls back to sensible defaults.
  const prefill = computed<RoundSettings>(() =>
    latest.value
      ? { period: latest.value.period, targetKg: latest.value.targetKg, penalty: latest.value.penalty }
      : { ...DEFAULT_SETTINGS }
  )

  const activeRound = computed(() => (openRound.value?.status === 'active' ? openRound.value : null))
  const myStart = computed(() => (activeRound.value ? findWeighIn(activeRound.value, myId.value, 'start') : null))
  const myEnd = computed(() => (activeRound.value ? findWeighIn(activeRound.value, myId.value, 'end') : null))
  const partnerStart = computed(() =>
    activeRound.value && partner.value ? findWeighIn(activeRound.value, partner.value.id, 'start') : null
  )
  const partnerEnd = computed(() =>
    activeRound.value && partner.value ? findWeighIn(activeRound.value, partner.value.id, 'end') : null
  )
  // Earlier weigh-in that would be used as my start weight if I never record one.
  const myFallback = computed(() =>
    activeRound.value && !myStart.value && isUsableFallback(myWeighInBeforeStart.value, activeRound.value.startsAt)
      ? myWeighInBeforeStart.value
      : null
  )

  async function fetchState() {
    const membership = await getMyCoupleMembership()

    if (!membership || membership.memberUserIds.length < 2) {
      coupleId.value = null
      partner.value = null
      latest.value = null
      return
    }

    // Close the round first if its end has passed, so we never show a
    // finished round as still running.
    await evaluateMyRounds()

    const partnerId = membership.memberUserIds.find((id) => id !== myId.value)
    const [profiles, round, latestWeighIn] = await Promise.all([
      getProfiles(partnerId ? [partnerId] : []),
      getLatestRound(membership.coupleId),
      getMyLatestWeighIn()
    ])

    coupleId.value = membership.coupleId
    partner.value = profiles[0] ?? null
    latest.value = round
    // A new round exists now, so the "set up next" step is over -- when this
    // round finishes, its result screen should show again.
    if (round && (round.status === 'proposed' || round.status === 'active')) {
      settingUpNext.value = false
    }
    myLatestWeighIn.value = latestWeighIn
    myWeighInBeforeStart.value =
      round?.status === 'active' && round.startsAt ? await getMyLatestWeighIn(round.startsAt) : null
  }

  async function load() {
    loading.value = true
    error.value = ''

    try {
      await fetchState()
    } catch (err: any) {
      error.value = friendlyError(err, "We couldn't load the round. Please try again.")
    } finally {
      loading.value = false
    }
  }

  // Quiet background refresh while waiting on the partner (they might agree
  // or suggest changes). Skipped mid-action; errors retry on the next tick.
  async function refresh() {
    if (saving.value || loading.value) return
    try {
      await fetchState()
    } catch {
      // try again next tick
    }
  }

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    saving.value = true
    actionError.value = ''

    try {
      await action()
      await fetchState()
      return true
    } catch (err: any) {
      actionError.value = friendlyError(err)
      // e.g. "your partner just changed the proposal" -- show the latest terms
      await fetchState().catch(() => undefined)
      return false
    } finally {
      saving.value = false
    }
  }

  function propose(settings: RoundSettings) {
    return run(() => proposeRound(settings))
  }

  function saveChanges(settings: RoundSettings) {
    const round = openRound.value
    return run(async () => {
      if (!round) throw new FriendlyError('There is no proposal to change.')
      await updateRoundProposal(round.id, settings)
    })
  }

  // Agree, optionally with my start weight. The round only starts once
  // both have agreed, so the weight is recorded only if it actually started
  // (if somehow it didn't, the active screen will ask again later).
  // `reviewedVersion` is the version that was on screen when the user opened
  // the Agree dialog. Live updates may refresh openRound meanwhile; sending
  // the reviewed version makes the server refuse if the terms changed.
  function agree(startWeightKg: number | null, reviewedVersion: number) {
    const round = openRound.value
    return run(async () => {
      if (!round) throw new FriendlyError('There is no proposal to agree to.')
      await acceptRound(round.id, reviewedVersion)
      if (startWeightKg !== null) {
        await recordStartWeight(round.id, startWeightKg)
      }
    })
  }

  function markPenaltyDone(done: boolean) {
    const round = finishedRound.value
    return run(async () => {
      if (!round) throw new FriendlyError('There is no finished round.')
      await setPenaltyDone(round.id, done)
    })
  }

  // "Propose the same again" from the result screen.
  function proposeSameAgain() {
    return run(() => proposeRound(prefill.value))
  }

  function startNextRoundSetup() {
    actionError.value = ''
    settingUpNext.value = true
  }

  function cancelNextRoundSetup() {
    settingUpNext.value = false
  }

  // Either partner withdraws / turns down a proposal; it is deleted (023).
  function cancelProposal() {
    const round = openRound.value
    return run(async () => {
      if (!round || round.status !== 'proposed') throw new FriendlyError('There is no proposal to cancel.')
      await cancelRoundProposal(round.id)
    })
  }

  // During the round: ask for a new penalty. `reviewedVersion` is the round
  // version on screen when the form opened.
  function requestNewPenalty(penalty: string, reviewedVersion: number) {
    const round = activeRound.value
    return run(async () => {
      if (!round) throw new FriendlyError('There is no running round.')
      await requestPenaltyChange(round.id, penalty, reviewedVersion)
    })
  }

  // Take back my own pending change (024). The edit stays used.
  function withdrawPenaltyRequest() {
    const round = activeRound.value
    return run(async () => {
      if (!round) throw new FriendlyError('There is no running round.')
      await withdrawPenaltyChange(round.id)
    })
  }

  // Agree / decline the partner's pending change, as it was on screen.
  function answerPenaltyChange(agree: boolean, reviewedVersion: number) {
    const round = activeRound.value
    return run(async () => {
      if (!round) throw new FriendlyError('There is no running round.')
      await respondPenaltyChange(round.id, reviewedVersion, agree)
    })
  }

  function saveStartWeight(weightKg: number) {
    const round = activeRound.value
    return run(async () => {
      if (!round) throw new FriendlyError('There is no running round.')
      await recordStartWeight(round.id, weightKg)
    })
  }

  return {
    loading,
    error,
    actionError,
    saving,
    myId,
    partner,
    openRound,
    activeRound,
    finishedRound,
    settingUpNext,
    view,
    prefill,
    myLatestWeighIn,
    myStart,
    myEnd,
    partnerStart,
    partnerEnd,
    myFallback,
    load,
    refresh,
    propose,
    saveChanges,
    agree,
    saveStartWeight,
    cancelProposal,
    requestNewPenalty,
    answerPenaltyChange,
    withdrawPenaltyRequest,
    markPenaltyDone,
    proposeSameAgain,
    startNextRoundSetup,
    cancelNextRoundSetup
  }
}
