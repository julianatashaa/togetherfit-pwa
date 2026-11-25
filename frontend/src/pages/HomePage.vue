<template>
  <div class="home-page">
    <!-- Loading: skeletons in the shape of the page -->
    <div v-if="loading && !data" class="home-page__stack" role="status" aria-label="Loading your home screen">
      <q-skeleton type="text" width="40%" height="22px" />
      <q-skeleton type="text" width="55%" height="34px" />
      <q-skeleton height="200px" class="home-page__skeleton" />
      <q-skeleton height="140px" class="home-page__skeleton" />
      <q-skeleton height="120px" class="home-page__skeleton" />
    </div>

    <div v-else-if="error && !data" class="tf-card home-page__problem" role="alert">
      <q-icon name="sym_r_cloud_off" color="negative" size="36px" aria-hidden="true" />
      <p>{{ error }}</p>
      <q-btn label="Try again" icon="sym_r_refresh" no-caps color="primary" @click="load" />
    </div>

    <div v-else-if="data" class="home-page__stack">
      <div class="home-page__hello">
        {{ greeting }}
        <strong>{{ myName }}</strong>
      </div>

      <NextStepCard :step="step" :countdown="countdown" :busy="reminding" @remind="remind" />

      <InstallCard variant="banner" />

      <CurrentRoundCard :round="data.round" :me="me" :partner="partnerProfile" :now="now" />

      <section aria-label="Weight progress" class="home-page__stack home-page__stack--tight">
        <WeightProgressCard
          v-for="(person, i) in data.partners"
          :key="person.profile.id"
          :person-name="person.profile.name"
          :photo-url="person.profile.avatarUrl"
          :tone="i === 0 ? 'coral' : 'mint'"
          :starting-weight="person.profile.startingWeight ?? 0"
          :current-weight="person.currentWeight"
          :goal-weight="person.profile.goalWeight ?? 0"
        />
      </section>

      <RoundRecordCard :record="data.record" />

      <section class="tf-card home-page__achievements" aria-labelledby="home-ach-title">
        <div class="home-page__section-head">
          <h2 id="home-ach-title">Achievements</h2>
          <router-link :to="{ name: 'achievements' }" class="home-page__link">See all</router-link>
        </div>
        <div v-if="recentAchievements.length" class="home-page__ach-grid">
          <AchievementTile
            v-for="a in recentAchievements"
            :key="a.code"
            :achievement="a"
            :timezone="timezone"
            compact
          />
        </div>
        <p v-else class="home-page__muted">
          None yet. Finish your first round together to unlock one.
        </p>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useProfileStore } from '../stores/profile'
import { useAuthStore } from '../stores/auth'
import { useLiveStore } from '../stores/live'
import { useDashboard } from '../composables/useDashboard'
import { nextStep, reminderText } from '../utils/nextStep'
import { DEFAULT_TIMEZONE, timeLeft } from '../utils/time'
import { hasSeenResult, shareOrCopy } from '../utils/device'
import NextStepCard from '../components/home/NextStepCard.vue'
import CurrentRoundCard from '../components/dashboard/CurrentRoundCard.vue'
import WeightProgressCard from '../components/dashboard/WeightProgressCard.vue'
import RoundRecordCard from '../components/dashboard/RoundRecordCard.vue'
import AchievementTile from '../components/achievements/AchievementTile.vue'
import InstallCard from '../components/pwa/InstallCard.vue'

// Only the countdown needs a clock; data changes arrive live (stores/live.ts).
const CLOCK_MS = 30_000

const $q = useQuasar()
const router = useRouter()
const profileStore = useProfileStore()
const authStore = useAuthStore()
const liveStore = useLiveStore()
const { data, loading, error, load } = useDashboard()

const now = ref(new Date())
const reminding = ref(false)
let clockTimer: ReturnType<typeof setInterval> | undefined

const myId = computed(() => authStore.user?.id ?? '')
const me = computed(() => profileStore.profile)
const myName = computed(() => me.value?.name || 'there')
const partnerProfile = computed(() => data.value?.partners.find((p) => p.profile.id !== myId.value)?.profile ?? null)
const partnerName = computed(() => partnerProfile.value?.name || 'your partner')
const timezone = computed(() => data.value?.round?.timezone ?? DEFAULT_TIMEZONE)

const greeting = computed(() => {
  const hour = now.value.getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
})

const step = computed(() => nextStep(data.value?.round ?? null, myId.value, partnerName.value, now.value))

const countdown = computed(() => {
  const r = data.value?.round
  return r?.status === 'active' && r.endsAt ? timeLeft(r.endsAt, now.value) : null
})

const recentAchievements = computed(() => (data.value?.achievements ?? []).filter((a) => a.achieved).slice(0, 2))

async function remind() {
  reminding.value = true
  try {
    const link = `${window.location.origin}/round`
    const result = await shareOrCopy(reminderText(step.value.kind, partnerName.value, link))
    if (result === 'copied') $q.notify({ message: `Reminder copied. Paste it to ${partnerName.value}.`, color: 'dark', icon: 'sym_r_content_copy' })
    if (result === 'failed') $q.notify({ message: "Couldn't share from this browser.", color: 'negative' })
  } finally {
    reminding.value = false
  }
}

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

// A round just closed and this device hasn't shown its result yet: show
// the celebration / penalty screen once.
watch(
  () => data.value?.round,
  (round) => {
    if (round && (round.status === 'passed' || round.status === 'failed') && !hasSeenResult(round.id)) {
      router.push({ name: 'round' })
    }
  }
)

onMounted(() => {
  load()
  clockTimer = setInterval(() => (now.value = new Date()), CLOCK_MS)
})

onBeforeUnmount(() => clearInterval(clockTimer))
</script>

<style scoped lang="scss">
.home-page {
  padding-top: 4px;

  &__stack {
    display: flex;
    flex-direction: column;
    gap: 14px;

    &--tight {
      gap: 12px;
    }
  }

  &__skeleton {
    border-radius: $tf-card-radius;
  }

  &__problem {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 8px;
    padding: 32px 20px;

    p {
      margin: 0;
    }
  }

  &__hello {
    color: $tf-text-secondary;
    font-weight: 600;
    font-size: 15px;
    margin: 0 2px;

    strong {
      display: block;
      color: $tf-text-primary;
      font-size: 24px;
      font-weight: 800;
      line-height: 1.2;
    }
  }

  &__section-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 12px;

    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 800;
    }
  }

  &__link {
    color: $primary;
    font-weight: 800;
    text-decoration: none;
    padding: 10px 4px;
  }

  &__ach-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  &__muted {
    margin: 0;
    color: $tf-text-secondary;
  }
}
</style>
