import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { getMyCoupleMembership } from '../services/coupleService'
import { getActiveChallenge } from '../services/challengeService'
import { getCheckinForDate, createCheckin } from '../services/weightService'
import { getCurrentCheckInDate, toDateOnly } from '../utils/checkInSchedule'

const UNIQUE_VIOLATION = '23505'

export function useCheckIn() {
  const router = useRouter()
  const authStore = useAuthStore()

  const loading = ref(true)
  const submitting = ref(false)
  const error = ref('')
  const alreadyCheckedIn = ref(false)

  const checkInDate = toDateOnly(getCurrentCheckInDate())
  let challengeId: string | null = null

  async function load() {
    loading.value = true
    error.value = ''

    try {
      const userId = authStore.user?.id

      if (!userId) {
        throw new Error('You must be signed in to check in.')
      }

      const membership = await getMyCoupleMembership()

      if (!membership) {
        throw new Error('You need to be paired with a partner before you can check in.')
      }

      const challenge = await getActiveChallenge(membership.coupleId)

      if (!challenge) {
        throw new Error('There is no active challenge to check in for.')
      }

      challengeId = challenge.id

      const existing = await getCheckinForDate(challenge.id, userId, checkInDate)
      alreadyCheckedIn.value = existing !== null
    } catch (err: any) {
      error.value = err.message || 'Unable to load check-in.'
    } finally {
      loading.value = false
    }
  }

  async function submitCheckIn(weightKg: number) {
    const userId = authStore.user?.id

    if (!userId || !challengeId) {
      throw new Error('Unable to submit check-in.')
    }

    submitting.value = true

    try {
      await createCheckin({ challengeId, userId, checkInDate, weightKg })
      alreadyCheckedIn.value = true
    } catch (err: any) {
      if (err.code === UNIQUE_VIOLATION) {
        alreadyCheckedIn.value = true
        throw new Error("You've already checked in for this week.")
      }
      throw new Error(err.message || 'Unable to save your check-in.')
    } finally {
      submitting.value = false
    }
  }

  async function goToDashboard() {
    await router.push('/dashboard')
  }

  return { loading, submitting, error, alreadyCheckedIn, checkInDate, load, submitCheckIn, goToDashboard }
}
