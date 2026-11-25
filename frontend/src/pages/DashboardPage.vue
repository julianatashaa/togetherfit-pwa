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
        v-if="data.hasActiveChallenge"
        label="Check in this week"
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
const { data, loading, error, load } = useDashboard()

const greetingName = computed(() => profileStore.profile?.name || 'there')
const headerPartners = computed(() => (data.value?.partners ?? []).map((p) => ({ name: p.profile.name })))

const nextCheckInDate = getCurrentCheckInDate().toISOString()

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
