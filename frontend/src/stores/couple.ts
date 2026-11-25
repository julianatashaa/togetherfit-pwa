import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { UserProfile } from '@shared/types/user'
import { getMyCoupleMembership } from '../services/coupleService'
import { getProfiles } from '../services/profileService'

// Who the user is paired with. Drives the route guards (not paired ->
// pairing screens) and the header's two avatars. Refreshed by the live
// store when couple_members changes (a partner joining).
//
//   none    -- not in any couple
//   waiting -- created an invite, alone in their couple
//   paired  -- two members
export type PairingState = 'none' | 'waiting' | 'paired'

export const useCoupleStore = defineStore('couple', () => {
  const coupleId = ref<string | null>(null)
  const memberIds = ref<string[]>([])
  const partner = ref<UserProfile | null>(null)
  const loaded = ref(false)

  const state = computed<PairingState>(() =>
    !coupleId.value ? 'none' : memberIds.value.length >= 2 ? 'paired' : 'waiting'
  )

  async function load(myId: string): Promise<PairingState> {
    const membership = await getMyCoupleMembership()
    coupleId.value = membership?.coupleId ?? null
    memberIds.value = membership?.memberUserIds ?? []

    const partnerId = memberIds.value.find((id) => id !== myId)
    partner.value = partnerId ? (await getProfiles([partnerId]))[0] ?? null : null
    loaded.value = true
    return state.value
  }

  function reset() {
    coupleId.value = null
    memberIds.value = []
    partner.value = null
    loaded.value = false
  }

  return { coupleId, memberIds, partner, loaded, state, load, reset }
})
