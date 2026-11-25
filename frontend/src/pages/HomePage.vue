<template>
  <div class="home-page">
    <div v-if="loading && !data" class="home-page__status" role="status" aria-label="Loading">
      <q-spinner color="primary" size="32px" />
    </div>

    <div v-else-if="error && !data" class="tf-card home-page__status" role="alert">
      <q-icon name="sym_r_cloud_off" color="negative" size="32px" />
      <div class="q-mt-sm">We couldn't load your home screen. Check your connection and try again.</div>
      <q-btn label="Try again" color="primary" class="q-mt-md" @click="load" />
    </div>

    <template v-else-if="data">
      <div class="home-page__hello">
        {{ greeting }}
        <strong>{{ greetingName }}</strong>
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
        <div v-for="person in data.partners" :key="person.profile.id" class="col-12">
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

  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useProfileStore } from '../stores/profile'
import { useAuthStore } from '../stores/auth'
import { useLiveStore } from '../stores/live'
import { useDashboard } from '../composables/useDashboard'
import CurrentRoundCard from '../components/dashboard/CurrentRoundCard.vue'
import WeightProgressCard from '../components/dashboard/WeightProgressCard.vue'
import RoundRecordCard from '../components/dashboard/RoundRecordCard.vue'
import AchievementBadge from '../components/dashboard/AchievementBadge.vue'

// Only the countdown needs a clock; data changes arrive live (stores/live.ts).
const CLOCK_MS = 30_000

const profileStore = useProfileStore()
const authStore = useAuthStore()
const liveStore = useLiveStore()
const { data, loading, error, load } = useDashboard()

const now = ref(new Date())
let clockTimer: ReturnType<typeof setInterval> | undefined

const myId = computed(() => authStore.user?.id ?? '')
const greetingName = computed(() => profileStore.profile?.name || 'there')
const partner = computed(() => data.value?.partners.find((p) => p.profile.id !== myId.value) ?? null)
const greeting = computed(() => {
  const hour = now.value.getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
})

// Reload quietly whenever the couple's data changes (partner checked in,
// agreed, round closed...). The page keeps showing the last data meanwhile.
watch(
  () => liveStore.tick,
  () => {
    if (!loading.value) load()
  }
)

// Close the running round the moment it ends.
watch(
  () => (data.value?.round?.status === 'active' ? data.value.round.endsAt : null),
  (endsAt) => liveStore.closeRoundAt(endsAt),
  { immediate: true }
)

onMounted(() => {
  load()
  clockTimer = setInterval(() => (now.value = new Date()), CLOCK_MS)
})

onBeforeUnmount(() => clearInterval(clockTimer))
</script>

<style scoped lang="scss">
.home-page {
  &__status {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 48px 16px;
  }

  &__hello {
    color: $tf-text-secondary;
    font-weight: 600;
    font-size: 15px;
    margin: 4px 2px 14px;

    strong {
      display: block;
      color: $tf-text-primary;
      font-size: 24px;
      font-weight: 800;
      line-height: 1.2;
    }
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
