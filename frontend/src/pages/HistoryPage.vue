<template>
  <div class="history-page">
    <div v-if="loading && !loaded" class="history-page__stack" role="status" aria-label="Loading your history">
      <q-skeleton height="300px" class="history-page__skeleton" />
      <q-skeleton height="120px" class="history-page__skeleton" />
      <q-skeleton height="120px" class="history-page__skeleton" />
    </div>

    <section v-else-if="error && !loaded" class="tf-card history-page__empty" role="alert">
      <q-icon name="sym_r_cloud_off" color="negative" size="36px" aria-hidden="true" />
      <p>{{ error }}</p>
      <q-btn label="Try again" icon="sym_r_refresh" no-caps color="primary" @click="load" />
    </section>

    <div v-else class="history-page__stack">
      <section class="tf-card" aria-labelledby="chart-title">
        <h2 id="chart-title" class="history-page__h2">Weight over time</h2>
        <WeightChart v-if="hasEnoughPoints" :series="series" :timezone="timezone" />
        <p v-else class="history-page__muted">
          Your chart starts once you've weighed in during a round. Your starting weights are already saved.
        </p>
      </section>

      <section aria-labelledby="rounds-title" class="history-page__stack history-page__stack--tight">
        <h2 id="rounds-title" class="history-page__h2 history-page__h2--outside">Past rounds</h2>

        <div v-if="!rounds.length" class="tf-card history-page__empty">
          <span class="history-page__icon" aria-hidden="true"><q-icon name="sym_r_flag" size="30px" /></span>
          <p class="q-mb-none"><strong>No finished rounds yet.</strong></p>
          <p class="history-page__muted">When a round ends, its result and penalty land here.</p>
          <q-btn no-caps label="Go to this round" icon="sym_r_flag" color="primary" :to="{ name: 'round' }" />
        </div>

        <article v-for="r in rounds" :key="r.id" class="tf-card history-page__round">
          <header class="history-page__round-head">
            <div>
              <div class="history-page__round-dates">{{ dateRange(r) }}</div>
              <div class="history-page__muted">
                {{ r.period === 'weekly' ? 'Weekly' : 'Monthly' }} · lose {{ r.targetKg }} kg each
              </div>
            </div>
            <span class="history-page__pill" :class="`history-page__pill--${r.status}`">
              {{ r.status === 'passed' ? 'Passed' : 'Failed' }}
            </span>
          </header>

          <ul class="history-page__people">
            <li v-for="p in peopleFor(r)" :key="p.userId">
              <PersonAvatar :name="p.name" :photo-url="p.photo" :size="28" :tone="p.tone" />
              <span class="history-page__person-name">{{ p.name }}</span>
              <span class="history-page__person-result">{{ p.summary }}</span>
            </li>
          </ul>

          <footer v-if="r.status === 'failed'" class="history-page__penalty">
            <q-icon name="sym_r_gavel" size="18px" aria-hidden="true" />
            <span class="history-page__penalty-text">{{ r.penalty }}</span>
            <span class="history-page__penalty-status">{{ penaltyStatus(r) }}</span>
          </footer>

          <PenaltyHistory
            :changes="r.penaltyChanges"
            :timezone="r.timezone"
            :my-id="myId"
            :my-name="profileStore.profile?.name || 'You'"
            :partner-name="partner?.name || 'Partner'"
            class="history-page__changes"
          />
        </article>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'
import { useCoupleStore } from '../stores/couple'
import { useLiveStore } from '../stores/live'
import { getRoundHistory, findWeighIn, type Round } from '../services/roundService'
import { getTimeline, type TimelinePoint } from '../services/weightTimelineService'
import { friendlyError } from '../utils/friendlyError'
import { DEFAULT_TIMEZONE } from '../utils/time'
import WeightChart from '../components/history/WeightChart.vue'
import type { ChartSeries } from '../components/history/chartTypes'
import PersonAvatar from '../components/shell/PersonAvatar.vue'
import PenaltyHistory from '../components/round/PenaltyHistory.vue'

const authStore = useAuthStore()
const profileStore = useProfileStore()
const coupleStore = useCoupleStore()
const liveStore = useLiveStore()

const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const rounds = ref<Round[]>([])
const timeline = ref<TimelinePoint[]>([])

const myId = computed(() => authStore.user?.id ?? '')
const partner = computed(() => coupleStore.partner)
const timezone = computed(() => rounds.value[0]?.timezone ?? DEFAULT_TIMEZONE)

const series = computed<ChartSeries[]>(() => {
  const list: ChartSeries[] = [
    { id: myId.value, name: profileStore.profile?.name || 'You', tone: 'coral', points: timeline.value.filter((t) => t.userId === myId.value) }
  ]
  if (partner.value) {
    list.push({ id: partner.value.id, name: partner.value.name || 'Partner', tone: 'mint', points: timeline.value.filter((t) => t.userId === partner.value!.id) })
  }
  return list
})

// One point each (just the onboarding weights) isn't much of a chart.
const hasEnoughPoints = computed(() => series.value.some((s) => s.points.length >= 2))

function dateRange(r: Round) {
  const fmt = (iso: string) => new Intl.DateTimeFormat('en-MY', { timeZone: r.timezone, day: 'numeric', month: 'short' }).format(new Date(iso))
  return r.startsAt && r.endsAt ? `${fmt(r.startsAt)} – ${fmt(r.endsAt)}` : ''
}

function peopleFor(r: Round) {
  const people = [
    { userId: myId.value, name: profileStore.profile?.name || 'You', photo: profileStore.profile?.avatarUrl, tone: 'coral' as const },
    ...(partner.value ? [{ userId: partner.value.id, name: partner.value.name || 'Partner', photo: partner.value.avatarUrl, tone: 'mint' as const }] : [])
  ]
  return people.map((p) => {
    const result = r.partners.find((x) => x.userId === p.userId)?.result
    const start = findWeighIn(r, p.userId, 'start')
    const end = findWeighIn(r, p.userId, 'end')
    const lost = start && end ? +(start.weightKg - end.weightKg).toFixed(2) : null
    const summary =
      result === 'missed' || !end ? 'Missed check-in' : `${result === 'passed' ? 'Passed' : 'Failed'} · lost ${lost} kg`
    return { ...p, summary }
  })
}

function penaltyStatus(r: Round) {
  const done = r.partners.filter((p) => p.penaltyDoneAt).length
  return done === r.partners.length ? 'Both done' : done === 0 ? 'Not done yet' : '1 of 2 done'
}

async function load() {
  if (!coupleStore.coupleId) return
  loading.value = true
  error.value = ''
  try {
    const [history, points] = await Promise.all([getRoundHistory(coupleStore.coupleId), getTimeline(coupleStore.memberIds)])
    rounds.value = history
    timeline.value = points
    loaded.value = true
  } catch (err) {
    error.value = friendlyError(err, "We couldn't load your history. Please try again.")
  } finally {
    loading.value = false
  }
}

watch(
  () => liveStore.tick,
  () => {
    if (!loading.value) load()
  }
)

onMounted(load)
</script>

<style scoped lang="scss">
.history-page {
  padding-top: 4px;

  &__stack {
    display: flex;
    flex-direction: column;
    gap: 14px;

    &--tight {
      gap: 10px;
    }
  }

  &__skeleton {
    border-radius: $tf-card-radius;
  }

  &__h2 {
    margin: 0 0 12px;
    font-size: 18px;
    font-weight: 800;

    &--outside {
      margin: 6px 4px 0;
    }
  }

  &__muted {
    margin: 0;
    color: $tf-text-secondary;
    font-size: 14px;
    line-height: 1.45;
  }

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 8px;
    padding: 28px 20px;

    p {
      margin: 0;
    }
  }

  &__icon {
    width: 56px;
    height: 56px;
    border-radius: 18px;
    background: $tf-coral-soft;
    color: $primary;
    display: grid;
    place-items: center;
  }

  &__round {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  &__round-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }

  &__round-dates {
    font-weight: 800;
    font-size: 16px;
  }

  &__pill {
    font-size: 13px;
    font-weight: 800;
    padding: 5px 12px;
    border-radius: 999px;

    &--passed {
      background: $tf-mint-soft;
      color: $secondary;
    }

    &--failed {
      background: $tf-berry-soft;
      color: $negative;
    }
  }

  &__people {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;

    li {
      display: flex;
      align-items: center;
      gap: 10px;
    }
  }

  &__person-name {
    flex: 1;
    font-weight: 700;
  }

  &__person-result {
    font-size: 14px;
    color: $tf-text-secondary;
    font-variant-numeric: tabular-nums;
  }

  &__penalty {
    display: flex;
    align-items: center;
    gap: 8px;
    background: $tf-berry-soft;
    color: $negative;
    border-radius: 14px;
    padding: 10px 12px;
    font-size: 14px;
  }

  &__changes {
    margin-top: 12px;
  }

  &__penalty-text {
    flex: 1;
    font-weight: 800;
    color: $tf-text-primary;
    word-break: break-word;
  }

  &__penalty-status {
    font-weight: 800;
    white-space: nowrap;
  }
}
</style>
