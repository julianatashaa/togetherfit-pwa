<template>
  <div class="checkin-page">
    <div v-if="loading" class="tf-card checkin-page__card" role="status" aria-label="Loading check-in">
      <q-skeleton type="text" width="60%" height="30px" />
      <q-skeleton height="90px" class="full-width" />
      <q-skeleton type="QBtn" class="full-width" height="52px" />
    </div>

    <section v-else-if="error || !round" class="tf-card checkin-page__card">
      <q-icon name="sym_r_info" color="primary" size="36px" aria-hidden="true" />
      <p class="q-my-sm">{{ error || 'There is no round running right now.' }}</p>
      <q-btn label="Go to the round" icon="sym_r_flag" no-caps color="primary" :to="{ name: 'round' }" />
    </section>

    <!-- Window not open yet -->
    <section v-else-if="!windowOpen" class="tf-card checkin-page__card">
      <q-icon name="sym_r_schedule" color="primary" size="40px" aria-hidden="true" />
      <h2 class="checkin-page__title">Check-in isn't open yet</h2>
      <p class="checkin-page__muted">
        It opens <strong>{{ formatRoundTime(round.checkinOpensAt!, round.timezone) }}</strong> and closes
        {{ formatRoundTime(round.endsAt!, round.timezone) }}.
      </p>
      <q-btn label="Back to the round" icon="sym_r_arrow_back" no-caps outline color="primary" :to="{ name: 'round' }" />
    </section>

    <!-- Need a start weight before the end check-in -->
    <section v-else-if="needsStartWeight" class="tf-card checkin-page__card">
      <h2 class="checkin-page__title">First, your start weight</h2>
      <p class="checkin-page__muted">
        We don't have a start weight for you this round, or a weigh-in from the week before it. Enter what you weighed when
        the round began ({{ formatRoundDate(round.startsAt!, round.timezone) }}). Your partner can see it, so be honest!
      </p>
      <BigWeightInput
        label="Start weight"
        submit-label="Save start weight"
        :initial-kg="latestWeighIn?.weightKg"
        :saving="submitting"
        @submit="handle(saveStartWeight, $event)"
      />
    </section>

    <!-- Check in / result -->
    <section v-else class="tf-card checkin-page__card">
      <div class="checkin-page__deadline">
        <q-icon name="sym_r_schedule" size="18px" aria-hidden="true" />
        Closes {{ formatRoundTime(round.endsAt!, round.timezone) }} · {{ timeLeft(round.endsAt!, now) }}
      </div>

      <template v-if="myEnd">
        <div class="checkin-page__result" :class="lostEnough ? 'checkin-page__result--pass' : 'checkin-page__result--short'" role="status">
          <q-icon :name="lostEnough ? 'sym_r_celebration' : 'sym_r_trending_down'" size="40px" aria-hidden="true" />
          <h2 class="checkin-page__title">{{ lostEnough ? 'Target reached!' : `${remainingKg} kg to go` }}</h2>
          <p class="checkin-page__numbers">
            {{ startKg }} kg → <strong>{{ myEnd.weightKg }} kg</strong> · lost {{ lostKg }} of {{ round.targetKg }} kg
          </p>
          <p class="checkin-page__muted q-mb-none">
            {{
              lostEnough
                ? "You've done your part. The team result comes when the round ends."
                : 'You can update your weight until the round ends.'
            }}
          </p>
        </div>
        <q-btn
          v-if="!editing"
          outline
          no-caps
          icon="sym_r_edit"
          label="Update my weight"
          color="primary"
          class="full-width"
          @click="editing = true"
        />
      </template>
      <template v-else>
        <h2 class="checkin-page__title">Time to weigh in</h2>
        <p class="checkin-page__muted">
          Start weight <strong>{{ startKg }} kg</strong>
          <template v-if="!myStart && fallback"> (your weigh-in from {{ formatRoundDate(fallback.weighedAt, round.timezone) }})</template>.
          Reach <strong>{{ goalKg }} kg</strong> or less to hit the {{ round.targetKg }} kg target.
        </p>
      </template>

      <BigWeightInput
        v-if="!myEnd || editing"
        :key="myEnd?.weightKg ?? 'new'"
        label="Your weight now"
        :submit-label="myEnd ? 'Save new weight' : 'Check in'"
        :initial-kg="myEnd?.weightKg ?? latestWeighIn?.weightKg"
        :saving="submitting"
        @submit="handle(submitCheckIn, $event)"
      >
        <q-btn v-if="myEnd" flat no-caps label="Cancel" color="grey-8" class="full-width" @click="editing = false" />
      </BigWeightInput>
    </section>

    <p v-if="submitError" class="checkin-page__error" role="alert">{{ submitError }}</p>
  </div>
</template>

<script setup lang="ts">
import { friendlyError } from '../utils/friendlyError'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useCheckIn } from '../composables/useCheckIn'
import { useLiveStore } from '../stores/live'
import { formatRoundDate, formatRoundTime, timeLeft } from '../utils/time'
import BigWeightInput from '../components/round/BigWeightInput.vue'

const submitError = ref('')
const editing = ref(false)
const now = ref(new Date())
const liveStore = useLiveStore()
let clockTimer: ReturnType<typeof setInterval> | undefined

const { loading, submitting, error, round, latestWeighIn, myStart, myEnd, fallback, needsStartWeight, load, saveStartWeight, submitCheckIn } =
  useCheckIn()

const windowOpen = computed(
  () => !!round.value?.checkinOpensAt && now.value.getTime() >= new Date(round.value.checkinOpensAt).getTime()
)
const startKg = computed(() => myStart.value?.weightKg ?? fallback.value?.weightKg ?? 0)
const goalKg = computed(() => +(startKg.value - (round.value?.targetKg ?? 0)).toFixed(2))
const lostKg = computed(() => (myEnd.value ? +(startKg.value - myEnd.value.weightKg).toFixed(2) : 0))
const lostEnough = computed(() => !!myEnd.value && lostKg.value >= (round.value?.targetKg ?? 0) - 1e-9)
const remainingKg = computed(() => (myEnd.value ? +(myEnd.value.weightKg - goalKg.value).toFixed(2) : 0))

async function handle(action: (kg: number) => Promise<void>, weightKg: number) {
  submitError.value = ''

  try {
    await action(weightKg)
    editing.value = false
  } catch (err: any) {
    submitError.value = friendlyError(err, "We couldn't save that. Please try again.")
  }
}

// Partner's changes / round closing arrive live.
watch(
  () => liveStore.tick,
  () => {
    if (!submitting.value) load()
  }
)

onMounted(() => {
  load()
  clockTimer = setInterval(() => (now.value = new Date()), 30000)
})

onBeforeUnmount(() => clearInterval(clockTimer))
</script>

<style scoped lang="scss">
.checkin-page {
  padding-top: 4px;
  display: flex;
  flex-direction: column;
  gap: 12px;

  &__card {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 12px;
    padding: 20px;
  }

  &__title {
    margin: 0;
    font-size: 24px;
    font-weight: 800;
    line-height: 1.2;
  }

  &__muted {
    margin: 0;
    color: $tf-text-secondary;
    line-height: 1.5;
  }

  &__deadline {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: $tf-sunny-soft;
    color: $tf-sunny-text;
    font-weight: 800;
    font-size: 13px;
    padding: 6px 12px;
    border-radius: 999px;
  }

  &__result {
    width: 100%;
    border-radius: 20px;
    padding: 18px 16px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;

    &--pass {
      background: $tf-mint-soft;
      color: $secondary;

      .checkin-page__title {
        color: $secondary;
      }
    }

    &--short {
      background: $tf-sunny-soft;
      color: $tf-sunny-text;

      .checkin-page__title {
        color: $tf-text-primary;
      }
    }
  }

  &__numbers {
    margin: 0;
    font-size: 16px;
    color: $tf-text-primary;
    font-variant-numeric: tabular-nums;
  }

  &__error {
    margin: 0 4px;
    color: $negative;
    font-weight: 700;
    text-align: center;
  }
}
</style>
