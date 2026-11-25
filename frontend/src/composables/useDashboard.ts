import { ref } from 'vue'
import type { UserProfile } from '@shared/types/user'
import { useAuthStore } from '../stores/auth'
import { getMyCoupleMembership } from '../services/coupleService'
import { getProfiles } from '../services/profileService'
import { getAchievementsWithStatus, type AchievementStatus } from '../services/achievementService'
import { evaluateMyRounds, getLatestRound, getRoundRecord, type Round, type RoundRecord } from '../services/roundService'
import { getLatestWeights } from '../services/weightTimelineService'
import { friendlyError, FriendlyError } from '../utils/friendlyError'

export interface PartnerProgress {
  profile: UserProfile
  // Latest point on the weight timeline (018); the onboarding weight if
  // they've never weighed in since.
  currentWeight: number
  lastWeighedAt: string | null
}

export interface DashboardData {
  // Me first, then my partner (if any).
  partners: PartnerProgress[]
  achievements: AchievementStatus[]
  hasCouple: boolean
  fullyPaired: boolean
  // Most recent round (any status); null if none yet or not fully paired.
  round: Round | null
  record: RoundRecord
}

const EMPTY_RECORD: RoundRecord = { passed: 0, failed: 0, passStreak: 0 }

export function useDashboard() {
  const authStore = useAuthStore()
  const data = ref<DashboardData | null>(null)
  const loading = ref(false)
  const error = ref('')

  async function load() {
    loading.value = true
    error.value = ''

    try {
      const userId = authStore.user?.id

      if (!userId) {
        throw new FriendlyError('Not signed in.')
      }

      const membership = await getMyCoupleMembership()
      const memberIds = membership?.memberUserIds ?? [userId]
      const fullyPaired = memberIds.length >= 2

      // Close the round first if its end time has passed (016), so the
      // dashboard never shows a finished round as still running.
      if (fullyPaired) {
        await evaluateMyRounds()
      }

      const [profiles, weights, achievements, round, record] = await Promise.all([
        getProfiles(memberIds),
        getLatestWeights(memberIds),
        getAchievementsWithStatus(userId),
        fullyPaired && membership ? getLatestRound(membership.coupleId) : Promise.resolve(null),
        fullyPaired && membership ? getRoundRecord(membership.coupleId) : Promise.resolve(EMPTY_RECORD)
      ])

      // Current user first, partner second.
      const ordered = [...profiles.filter((p) => p.id === userId), ...profiles.filter((p) => p.id !== userId)]

      data.value = {
        partners: ordered.map((profile) => {
          const latest = weights.get(profile.id)
          return {
            profile,
            currentWeight: latest?.weightKg ?? profile.startingWeight ?? 0,
            lastWeighedAt: latest && latest.kind !== 'onboarding' ? latest.weighedAt : null
          }
        }),
        achievements,
        hasCouple: !!membership,
        fullyPaired,
        round,
        record
      }
    } catch (err: any) {
      error.value = friendlyError(err, "We couldn't load your home screen. Check your connection and try again.")
    } finally {
      loading.value = false
    }
  }

  return { data, loading, error, load }
}
