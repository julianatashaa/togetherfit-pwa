import { ref } from 'vue'
import type { UserProfile } from '@shared/types/user'
import { useAuthStore } from '../stores/auth'
import { getMyCoupleMembership } from '../services/coupleService'
import { getActiveChallenge } from '../services/challengeService'
import { getProfiles } from '../services/profileService'
import { getLatestCheckins } from '../services/weightService'
import { getCoupleStreak, type CoupleStreak } from '../services/streakService'
import { getAchievementsWithStatus, type AchievementStatus } from '../services/achievementService'
import { evaluateMyRounds, getLatestRound, type Round } from '../services/roundService'

export interface PartnerProgress {
  profile: UserProfile
  currentWeight: number
}

export interface DashboardData {
  partners: PartnerProgress[]
  streak: CoupleStreak
  achievements: AchievementStatus[]
  hasCouple: boolean
  hasActiveChallenge: boolean
  // Most recent round (any status), null if none yet or not fully paired.
  round: Round | null
}

const EMPTY_STREAK: CoupleStreak = { successfulWeeks: 0, failedStreak: 0, consequenceLevel: 0 }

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
        throw new Error('Not signed in.')
      }

      const membership = await getMyCoupleMembership()

      if (!membership) {
        data.value = {
          partners: [],
          streak: EMPTY_STREAK,
          achievements: await getAchievementsWithStatus(userId),
          hasCouple: false,
          hasActiveChallenge: false,
          round: null
        }
        return
      }

      const fullyPaired = membership.memberUserIds.length >= 2

      // Close the round first if its end time has passed (016), so the
      // dashboard never shows a finished round as still running.
      if (fullyPaired) {
        await evaluateMyRounds()
      }

      const [challenge, profiles, achievements, round] = await Promise.all([
        getActiveChallenge(membership.coupleId),
        getProfiles(membership.memberUserIds),
        getAchievementsWithStatus(userId),
        fullyPaired ? getLatestRound(membership.coupleId) : Promise.resolve(null)
      ])

      // Current user first, partner second. (A comparator that only looks
      // at one argument isn't a valid sort order, so the result used to
      // depend on the order rows came back from the database.)
      const sortedProfiles = [
        ...profiles.filter((p) => p.id === userId),
        ...profiles.filter((p) => p.id !== userId)
      ]

      if (!challenge) {
        data.value = {
          partners: sortedProfiles.map((profile) => ({
            profile,
            currentWeight: profile.startingWeight ?? 0
          })),
          streak: EMPTY_STREAK,
          achievements,
          hasCouple: true,
          hasActiveChallenge: false,
          round
        }
        return
      }

      const [checkins, streak] = await Promise.all([
        getLatestCheckins(challenge.id, membership.memberUserIds),
        getCoupleStreak(challenge.id)
      ])

      const weightByUser = new Map(checkins.map((c) => [c.userId, c.weightKg]))

      data.value = {
        partners: sortedProfiles.map((profile) => ({
          profile,
          currentWeight: weightByUser.get(profile.id) ?? profile.startingWeight ?? 0
        })),
        streak,
        achievements,
        hasCouple: true,
        hasActiveChallenge: true,
        round
      }
    } catch (err: any) {
      error.value = err.message || 'Unable to load dashboard data.'
    } finally {
      loading.value = false
    }
  }

  return { data, loading, error, load }
}
