<template>
  <div class="dashboard-page">
    <div v-if="loading" class="dashboard-page__status">
      <q-spinner color="primary" size="32px" />
    </div>

    <div v-else-if="error" class="dashboard-page__status">
      <q-icon name="error_outline" color="negative" size="32px" />
      <div class="text-negative q-mt-sm">{{ error }}</div>
      <q-btn flat label="Retry" color="primary" class="q-mt-sm" @click="load" />
    </div>

    <template v-else-if="data">
      <CoupleHeader :greeting-name="greetingName" :partners="headerPartners" class="q-mb-md" />

      <div v-if="!data.hasCouple" class="tf-card dashboard-page__empty q-mb-md">
        You're not paired with a partner yet. Once you are, their progress will show up here too.
        <q-btn
          label="Pair with a partner"
          color="primary"
          class="q-mt-sm"
          @click="router.push({ name: 'pairing' })"
        />
      </div>

      <div v-else-if="data.partners.length < 2" class="tf-card dashboard-page__empty q-mb-md">
        Waiting for your partner to join.
        <q-btn label="View invite code" color="primary" class="q-mt-sm" @click="router.push({ name: 'pairing' })" />
      </div>

      <div v-else-if="!data.hasActiveChallenge" class="tf-card dashboard-page__empty q-mb-md">
        No active challenge yet for you and your partner.
      </div>

      <q-card v-if="data.partners.length >= 2" flat class="tf-card round-card q-mb-md">
        <div class="round-card__text">
          <div class="text-subtitle1 round-card__title">{{ roundCard.title }}</div>
          <div class="round-card__hint">{{ roundCard.hint }}</div>
        </div>
        <q-btn :label="roundCard.action" color="primary" no-caps @click="router.push({ name: 'round' })" />
      </q-card>

      <template v-if="data.partners.length > 0">
        <div class="row q-col-gutter-md q-mb-md">
          <div v-for="partner in data.partners" :key="partner.profile.id" class="col-12 col-md-6">
            <WeightProgressCard
              :person-name="partner.profile.name"
              :starting-weight="partner.profile.startingWeight ?? 0"
              :current-weight="partner.currentWeight"
              :goal-weight="partner.profile.goalWeight ?? 0"
            />
          </div>
        </div>
      </template>

      <ChallengeStreakCard
        v-if="data.hasActiveChallenge"
        :successful-weeks="data.streak.successfulWeeks"
        :failed-streak="data.streak.failedStreak"
        :consequence-level="data.streak.consequenceLevel"
        class="q-mb-md"
      />

      <CheckInCountdown v-if="data.hasActiveChallenge" :next-check-in-date="nextCheckInDate" class="q-mb-md" />

      <q-btn
        v-if="checkInOpen"
        label="Round check-in"
        color="primary"
        class="full-width q-mb-md"
        @click="router.push({ name: 'check-in' })"
      />

      <q-card flat class="tf-card achievements-card">
        <div class="text-subtitle1 achievements-card__title">Achievements</div>
        <div class="achievements-card__list">
          <AchievementBadge
            v-for="achievement in data.achievements"
            :key="achievement.code"
            :title="achievement.name"
            :icon="achievement.icon"
            :achieved="achievement.achieved"
          />
        </div>
      </q-card>
    </template>

    <div class="dashboard-page__logout">
      <q-btn flat label="Logout" color="primary" @click="signOut" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import { useProfileStore } from '../stores/profile'
import { useAuthStore } from '../stores/auth'
import { useDashboard } from '../composables/useDashboard'
import { getCurrentCheckInDate } from '../utils/checkInSchedule'
import CoupleHeader from '../components/dashboard/CoupleHeader.vue'
import WeightProgressCard from '../components/dashboard/WeightProgressCard.vue'
import ChallengeStreakCard from '../components/dashboard/ChallengeStreakCard.vue'
import CheckInCountdown from '../components/dashboard/CheckInCountdown.vue'
import AchievementBadge from '../components/dashboard/AchievementBadge.vue'

const router = useRouter()
const { signOut } = useAuth()
const profileStore = useProfileStore()
const authStore = useAuthStore()
const { data, loading, error, load } = useDashboard()

const greetingName = computed(() => profileStore.profile?.name || 'there')
const headerPartners = computed(() => (data.value?.partners ?? []).map((p) => ({ name: p.profile.name })))

const nextCheckInDate = getCurrentCheckInDate().toISOString()

// The end-of-round check-in window (migration 016) is open right now.
const checkInOpen = computed(() => {
  const round = data.value?.round
  return (
    round?.status === 'active' &&
    !!round.checkinOpensAt &&
    !!round.endsAt &&
    Date.now() >= new Date(round.checkinOpensAt).getTime() &&
    Date.now() <= new Date(round.endsAt).getTime()
  )
})

// Entry point to the Round page. (The full round display -- goal, denda,
// countdown, check-in status -- replaces this in a later step.)
const roundCard = computed(() => {
  const round = data.value?.round
  const me = authStore.user?.id
  const partnerName = data.value?.partners.find((p) => p.profile.id !== me)?.profile.name || 'your partner'

  if (round?.status === 'proposed') {
    return round.proposedBy === me
      ? { title: 'Round proposed', hint: `Waiting for ${partnerName} to agree.`, action: 'View' }
      : { title: `${partnerName} proposed a round`, hint: 'Agree or suggest changes.', action: 'Review' }
  }

  if (round?.status === 'active') {
    return { title: 'Round in progress', hint: `Lose ${round.targetKg} kg each · denda: ${round.denda}`, action: 'Details' }
  }

  if (round?.status === 'passed') {
    return { title: 'Round passed 🎉', hint: 'You both made it. Set up the next one?', action: 'See result' }
  }

  if (round?.status === 'failed') {
    const mine = round.partners.find((p) => p.userId === me)
    return mine?.dendaDoneAt
      ? { title: 'Round failed', hint: 'Your denda is done. Set up the next round?', action: 'See result' }
      : { title: 'Round failed — you kena', hint: round.denda, action: 'Denda' }
  }

  return { title: 'No round yet', hint: 'Agree on a target and a denda together.', action: 'Set up round' }
})

onMounted(load)
</script>

<style scoped lang="scss">
.dashboard-page {
  max-width: 720px;
  margin: 0 auto;
  padding: 20px 16px 40px;

  &__status {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 60px 0;
  }

  &__empty {
    padding: var(--tf-card-padding);
    color: $tf-text-secondary;
    text-align: center;
  }

  &__logout {
    display: flex;
    justify-content: center;
    margin-top: 8px;
  }
}

.round-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  &__title {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__hint {
    font-size: 13px;
    color: $tf-text-secondary;
    margin-top: 2px;
    word-break: break-word;
  }
}

.achievements-card {
  display: flex;
  flex-direction: column;
  gap: 12px;

  &__title {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
}
</style>
