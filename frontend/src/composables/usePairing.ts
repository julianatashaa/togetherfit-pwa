import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useCoupleStore } from '../stores/couple'
import {
  getMyCoupleMembership,
  createInvite,
  joinCoupleByCode,
  getMyPendingInvite,
  type CoupleInvite
} from '../services/coupleService'
import { friendlyError } from '../utils/friendlyError'

export type PairingStatus = 'unpaired' | 'waiting' | 'paired'

export function usePairing() {
  const router = useRouter()
  const authStore = useAuthStore()
  const coupleStore = useCoupleStore()
  // The user's own (solo) couple while waiting, for live updates.
  const coupleId = ref<string | null>(null)

  const loading = ref(true)
  const error = ref('')
  const status = ref<PairingStatus>('unpaired')
  const invite = ref<CoupleInvite | null>(null)
  const creating = ref(false)
  const joining = ref(false)
  const joinError = ref('')

  // The route guard reads the couple store, so refresh it first -- otherwise
  // it would still think we're unpaired and send us straight back here.
  async function goHome() {
    if (authStore.user) await coupleStore.load(authStore.user.id)
    await router.replace({ name: 'home' })
  }

  async function load() {
    loading.value = true
    error.value = ''

    try {
      const membership = await getMyCoupleMembership()
      coupleId.value = membership?.coupleId ?? null

      if (!membership) {
        status.value = 'unpaired'
        invite.value = null
        return
      }

      if (membership.memberUserIds.length >= 2) {
        status.value = 'paired'
        await goHome()
        return
      }

      status.value = 'waiting'
      invite.value = await getMyPendingInvite()
    } catch (err: any) {
      error.value = friendlyError(err, "We couldn't check your pairing. Please try again.")
    } finally {
      loading.value = false
    }
  }

  // Quiet re-check while the inviter waits on this screen, so they move on
  // to Home by themselves once their partner joins. Errors are
  // ignored here -- the next tick simply tries again.
  async function checkIfPartnerJoined() {
    if (status.value !== 'waiting' || joining.value) {
      return
    }

    try {
      const membership = await getMyCoupleMembership()

      if (membership && membership.memberUserIds.length >= 2) {
        status.value = 'paired'
        await goHome()
      }
    } catch {
      // try again next tick
    }
  }

  async function generateInvite() {
    creating.value = true
    error.value = ''

    try {
      invite.value = await createInvite()
      status.value = 'waiting'
      coupleId.value = (await getMyCoupleMembership())?.coupleId ?? null
    } catch (err: any) {
      error.value = friendlyError(err, "We couldn't create an invite. Please try again.")
    } finally {
      creating.value = false
    }
  }

  async function joinWithCode(code: string) {
    joinError.value = ''
    joining.value = true

    try {
      await joinCoupleByCode(code.trim())
      await goHome()
    } catch (err: any) {
      joinError.value = friendlyError(err, "That code didn't work. Check it and try again.")
    } finally {
      joining.value = false
    }
  }

  return {
    loading,
    error,
    status,
    invite,
    creating,
    joining,
    joinError,
    load,
    checkIfPartnerJoined,
    coupleId,
    generateInvite,
    joinWithCode
  }
}
