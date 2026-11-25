import { computed, ref } from 'vue'
import type { UserProfile } from '@shared/types/user'
import { useAuthStore } from '../stores/auth'
import { getMyCoupleMembership } from '../services/coupleService'
import { getProfiles } from '../services/profileService'
import {
  acceptRound,
  getLatestRound,
  proposeRound,
  updateRoundProposal,
  type Round,
  type RoundSettings
} from '../services/roundService'

// What the Round page should show:
//  unpaired -- no partner yet, nothing to set up
//  setup    -- no round being negotiated or running: propose one
//  waiting  -- I proposed (or last edited) it; partner still has to agree
//  review   -- partner proposed it; I can agree (Setuju) or suggest changes
//  active   -- both agreed, round is running
export type RoundView = 'unpaired' | 'setup' | 'waiting' | 'review' | 'active'

export const DEFAULT_SETTINGS: RoundSettings = { period: 'weekly', targetKg: 0.5, denda: '' }

export function useRound() {
  const authStore = useAuthStore()

  const loading = ref(true)
  const error = ref('')
  const actionError = ref('')
  const saving = ref(false)
  const coupleId = ref<string | null>(null)
  const partner = ref<UserProfile | null>(null)
  const latest = ref<Round | null>(null)

  const myId = computed(() => authStore.user?.id ?? '')

  const openRound = computed(() =>
    latest.value && (latest.value.status === 'proposed' || latest.value.status === 'active') ? latest.value : null
  )

  const view = computed<RoundView>(() => {
    if (!coupleId.value || !partner.value) return 'unpaired'
    const round = openRound.value
    if (!round) return 'setup'
    if (round.status === 'active') return 'active'
    return round.proposedBy === myId.value ? 'waiting' : 'review'
  })

  // Settings to prefill a new proposal with: the most recent round's, so
  // "same again" is one tap. Falls back to sensible defaults.
  const prefill = computed<RoundSettings>(() =>
    latest.value
      ? { period: latest.value.period, targetKg: latest.value.targetKg, denda: latest.value.denda }
      : { ...DEFAULT_SETTINGS }
  )

  async function fetchState() {
    const membership = await getMyCoupleMembership()

    if (!membership || membership.memberUserIds.length < 2) {
      coupleId.value = null
      partner.value = null
      latest.value = null
      return
    }

    const partnerId = membership.memberUserIds.find((id) => id !== myId.value)
    const [profiles, round] = await Promise.all([
      getProfiles(partnerId ? [partnerId] : []),
      getLatestRound(membership.coupleId)
    ])

    coupleId.value = membership.coupleId
    partner.value = profiles[0] ?? null
    latest.value = round
  }

  async function load() {
    loading.value = true
    error.value = ''

    try {
      await fetchState()
    } catch (err: any) {
      error.value = err.message || 'Unable to load the round.'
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
      actionError.value = err.message || 'Something went wrong. Please try again.'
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
      if (!round) throw new Error('There is no proposal to change.')
      await updateRoundProposal(round.id, settings)
    })
  }

  function agree() {
    const round = openRound.value
    return run(async () => {
      if (!round) throw new Error('There is no proposal to agree to.')
      await acceptRound(round.id, round.version)
    })
  }

  return {
    loading,
    error,
    actionError,
    saving,
    partner,
    openRound,
    view,
    prefill,
    load,
    refresh,
    propose,
    saveChanges,
    agree
  }
}
