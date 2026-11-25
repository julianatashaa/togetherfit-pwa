import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { getMyCoupleMembership } from '../services/coupleService'
import {
  evaluateMyRounds,
  findWeighIn,
  getLatestRound,
  getMyLatestWeighIn,
  isUsableFallback,
  recordStartWeight,
  submitEndCheckin,
  type Round,
  type WeighIn
} from '../services/roundService'
import { friendlyError, FriendlyError } from '../utils/friendlyError'

// End-of-round check-in (migration 016): one per partner per round, inside
// the round's check-in window, correctable until the round ends. Compared
// against the partner's START weight for this round.
export function useCheckIn() {
  const router = useRouter()
  const authStore = useAuthStore()

  const loading = ref(true)
  const submitting = ref(false)
  const error = ref('')
  const round = ref<Round | null>(null)
  const latestWeighIn = ref<WeighIn | null>(null)
  const weighInBeforeStart = ref<WeighIn | null>(null)

  const myId = computed(() => authStore.user?.id ?? '')
  const myStart = computed(() => (round.value ? findWeighIn(round.value, myId.value, 'start') : null))
  const myEnd = computed(() => (round.value ? findWeighIn(round.value, myId.value, 'end') : null))
  const fallback = computed(() =>
    !myStart.value && round.value && isUsableFallback(weighInBeforeStart.value, round.value.startsAt)
      ? weighInBeforeStart.value
      : null
  )
  // Without a start weight (recorded or a usable fallback) the server will
  // refuse the end check-in, so ask for the start weight first.
  const needsStartWeight = computed(() => !!round.value && !myStart.value && !fallback.value)

  async function fetchState() {
    const userId = myId.value

    if (!userId) {
      throw new FriendlyError('You must be signed in to check in.')
    }

    const membership = await getMyCoupleMembership()

    if (!membership || membership.memberUserIds.length < 2) {
      throw new FriendlyError('You need to be paired with a partner before you can check in.')
    }

    await evaluateMyRounds()
    const latest = await getLatestRound(membership.coupleId)

    if (!latest || latest.status !== 'active') {
      round.value = null
      throw new FriendlyError('There is no round running right now.')
    }

    round.value = latest
    const [nowWeighIn, beforeStart] = await Promise.all([
      getMyLatestWeighIn(),
      latest.startsAt ? getMyLatestWeighIn(latest.startsAt) : Promise.resolve(null)
    ])
    latestWeighIn.value = nowWeighIn
    weighInBeforeStart.value = beforeStart
  }

  async function load() {
    loading.value = true
    error.value = ''

    try {
      await fetchState()
    } catch (err: any) {
      error.value = friendlyError(err, "We couldn't load your check-in. Please try again.")
    } finally {
      loading.value = false
    }
  }

  async function act(action: (roundId: string) => Promise<void>) {
    if (!round.value) {
      throw new FriendlyError('There is no round running right now.')
    }

    submitting.value = true

    try {
      await action(round.value.id)
      await fetchState()
    } finally {
      submitting.value = false
    }
  }

  const saveStartWeight = (weightKg: number) => act((id) => recordStartWeight(id, weightKg))
  const submitCheckIn = (weightKg: number) => act((id) => submitEndCheckin(id, weightKg))

  async function goToRound() {
    await router.push({ name: 'round' })
  }

  return {
    loading,
    submitting,
    error,
    round,
    latestWeighIn,
    myStart,
    myEnd,
    fallback,
    needsStartWeight,
    load,
    saveStartWeight,
    submitCheckIn,
    goToRound
  }
}
