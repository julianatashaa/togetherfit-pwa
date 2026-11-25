<template>
  <div class="checkin-page flex flex-center column">
    <q-card flat class="tf-card checkin-page__card">
      <div v-if="loading" class="checkin-page__status">
        <q-spinner color="primary" size="32px" />
      </div>

      <template v-else-if="error || !round">
        <q-icon name="info" color="primary" size="32px" />
        <div class="q-mt-sm">{{ error || 'There is no round running right now.' }}</div>
        <q-btn flat label="Go to round" color="primary" class="q-mt-md" @click="router.push({ name: 'round' })" />
      </template>

      <!-- Window not open yet -->
      <template v-else-if="!windowOpen">
        <q-icon name="schedule" color="primary" size="32px" />
        <div class="text-h6 q-mt-sm">Check-in isn't open yet</div>
        <div class="checkin-page__subtitle">
          It opens {{ formatRoundTime(round.checkinOpensAt!, round.timezone) }} and closes
          {{ formatRoundTime(round.endsAt!, round.timezone) }}.
        </div>
      </template>

      <!-- Need a start weight before the end check-in -->
      <template v-else-if="needsStartWeight">
        <div class="text-h6">First, your start weight</div>
        <div class="checkin-page__subtitle">
          There's no start weight for you this round, and no weigh-in from the week before it started.
          Enter what you weighed when the round began ({{ formatRoundDate(round.startsAt!, round.timezone) }}) —
          {{ partnerHint }}
        </div>
        <WeightForm
          label="Start weight (kg)"
          submit-label="Save start weight"
          :initial-kg="latestWeighIn?.weightKg"
          :saving="submitting"
          class="q-mt-md"
          @submit="handle(saveStartWeight, $event)"
        />
      </template>

      <!-- Check in (or correct it) -->
      <template v-else>
        <div class="text-h6">{{ myEnd ? 'You checked in' : 'End-of-round check-in' }}</div>
        <div class="checkin-page__subtitle">
          Closes {{ formatRoundTime(round.endsAt!, round.timezone) }} ({{ timeLeft(round.endsAt!) }}).
        </div>

        <div class="checkin-page__baseline">
          <div>
            Start weight: <b>{{ startKg }} kg</b>
            <span v-if="!myStart && fallback" class="checkin-page__muted">
              (your weigh-in from {{ formatRoundDate(fallback.weighedAt, round.timezone) }})
            </span>
          </div>
          <div>Target: lose <b>{{ round.targetKg }} kg</b> → reach <b>{{ goalKg }} kg</b> or less</div>
          <div v-if="myEnd" class="q-mt-xs">
            Your check-in: <b>{{ myEnd.weightKg }} kg</b> —
            <span :class="lostEnough ? 'text-positive' : 'text-negative'">
              {{ lostEnough ? 'target reached' : `${remainingKg} kg to go` }}
            </span>
          </div>
        </div>

        <WeightForm
          :key="myEnd?.weightKg ?? 'new'"
          label="Your weight now (kg)"
          :submit-label="myEnd ? 'Update check-in' : 'Save check-in'"
          :initial-kg="myEnd?.weightKg"
          :hint="myEnd ? 'You can correct it until the round ends.' : undefined"
          :saving="submitting"
          class="q-mt-md"
          @submit="handle(submitCheckIn, $event)"
        />
      </template>

      <div v-if="submitError" class="text-negative q-mt-md">{{ submitError }}</div>

      <q-btn
        v-if="!loading"
        flat
        dense
        size="sm"
        label="Back to dashboard"
        color="grey-7"
        class="q-mt-lg"
        @click="goToDashboard"
      />
    </q-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useCheckIn } from '../composables/useCheckIn'
import { formatRoundDate, formatRoundTime, timeLeft } from '../utils/time'
import WeightForm from '../components/round/WeightForm.vue'

const router = useRouter()
const submitError = ref('')

const {
  loading,
  submitting,
  error,
  round,
  latestWeighIn,
  myStart,
  myEnd,
  fallback,
  needsStartWeight,
  load,
  saveStartWeight,
  submitCheckIn,
  goToDashboard
} = useCheckIn()

const windowOpen = computed(
  () => !!round.value?.checkinOpensAt && Date.now() >= new Date(round.value.checkinOpensAt).getTime()
)
const startKg = computed(() => myStart.value?.weightKg ?? fallback.value?.weightKg ?? 0)
const goalKg = computed(() => +(startKg.value - (round.value?.targetKg ?? 0)).toFixed(2))
const lostEnough = computed(() => !!myEnd.value && startKg.value - myEnd.value.weightKg >= (round.value?.targetKg ?? 0) - 1e-9)
const remainingKg = computed(() => (myEnd.value ? +(myEnd.value.weightKg - goalKg.value).toFixed(2) : 0))
const partnerHint = 'your partner can see it, so be honest.'

async function handle(action: (kg: number) => Promise<void>, weightKg: number) {
  submitError.value = ''

  try {
    await action(weightKg)
  } catch (err: any) {
    submitError.value = err.message || 'Unable to save. Please try again.'
  }
}

onMounted(load)
</script>

<style scoped lang="scss">
.checkin-page {
  min-height: 100vh;
  padding: 24px;

  &__card {
    width: 100%;
    max-width: 420px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  &__status {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 24px 0;
  }

  &__subtitle {
    color: $tf-text-secondary;
    font-size: 13px;
    margin-top: 4px;
  }

  &__baseline {
    width: 100%;
    margin-top: 16px;
    background: $tf-bg;
    border-radius: 8px;
    padding: 12px 14px;
    text-align: left;
    font-size: 13px;
    color: $tf-text-primary;
  }

  &__muted {
    color: $tf-text-secondary;
  }
}
</style>
