<template>
  <div class="dashboard-page">
    <div v-if="loading && !data" class="dashboard-page__status">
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

      <div v-else-if="!data.fullyPaired" class="tf-card dashboard-page__empty q-mb-md">
        Waiting for your partner to join.
        <q-btn label="View invite code" color="primary" class="q-mt-sm" @click="router.push({ name: 'pairing' })" />
      </div>

      <CurrentRoundCard
        v-if="data.fullyPaired && partner"
        :round="data.round"
        :my-id="myId"
        :my-name="greetingName"
        :partner-id="partner.profile.id"
        :partner-name="partner.profile.name || 'your partner'"
        :now="now"
        class="q-mb-md"
      />

      <div class="row q-col-gutter-md q-mb-md">
        <div v-for="person in data.partners" :key="person.profile.id" class="col-12 col-md-6">
          <WeightProgressCard
            :person-name="person.profile.name"
            :starting-weight="person.profile.startingWeight ?? 0"
            :current-weight="person.currentWeight"
            :goal-weight="person.profile.goalWeight ?? 0"
          />
        </div>
      </div>

      <RoundRecordCard v-if="data.fullyPaired" :record="data.record" class="q-mb-md" />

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
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import { useProfileStore } from '../stores/profile'
import { useAuthStore } from '../stores/auth'
import { useDashboard } from '../composables/useDashboard'
import CoupleHeader from '../components/dashboard/CoupleHeader.vue'
import CurrentRoundCard from '../components/dashboard/CurrentRoundCard.vue'
import WeightProgressCard from '../components/dashboard/WeightProgressCard.vue'
import RoundRecordCard from '../components/dashboard/RoundRecordCard.vue'
import AchievementBadge from '../components/dashboard/AchievementBadge.vue'

const CLOCK_MS = 30_000
// Re-fetch now and then so the partner's check-in (and a round closing at
// 23:59) shows up without a manual reload.
const REFRESH_MS = 60_000

const router = useRouter()
const { signOut } = useAuth()
const profileStore = useProfileStore()
const authStore = useAuthStore()
const { data, loading, error, load } = useDashboard()

const now = ref(new Date())
let clockTimer: ReturnType<typeof setInterval> | undefined
let refreshTimer: ReturnType<typeof setInterval> | undefined

const myId = computed(() => authStore.user?.id ?? '')
const greetingName = computed(() => profileStore.profile?.name || 'there')
const headerPartners = computed(() => (data.value?.partners ?? []).map((p) => ({ name: p.profile.name })))
const partner = computed(() => data.value?.partners.find((p) => p.profile.id !== myId.value) ?? null)

onMounted(() => {
  load()
  clockTimer = setInterval(() => (now.value = new Date()), CLOCK_MS)
  refreshTimer = setInterval(() => {
    if (!loading.value) load()
  }, REFRESH_MS)
})

onBeforeUnmount(() => {
  clearInterval(clockTimer)
  clearInterval(refreshTimer)
})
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
