<template>
  <!-- Running round: goal, penalty at stake, countdown, both partners' status -->
  <q-card v-if="round && round.status === 'active'" flat class="tf-card current-round">
    <div class="current-round__head">
      <div>
        <div class="text-subtitle1 current-round__title">This round</div>
        <div class="current-round__muted">{{ round.period === 'weekly' ? 'Weekly' : 'Monthly' }} · same target for both</div>
      </div>
      <div class="current-round__countdown">
        <div class="current-round__left">{{ timeLeft(round.endsAt!, now) }}</div>
        <div class="current-round__muted">ends {{ formatRoundTime(round.endsAt!, round.timezone) }}</div>
      </div>
    </div>

    <q-linear-progress :value="elapsed" rounded size="8px" color="primary" track-color="grey-3" />

    <div class="current-round__terms">
      <div class="current-round__term">
        <q-icon name="trending_down" color="secondary" size="20px" />
        <div>
          <div class="current-round__muted">Goal</div>
          <div class="current-round__value">Lose {{ round.targetKg }} kg each</div>
        </div>
      </div>
      <div class="current-round__term">
        <q-icon name="gavel" color="accent" size="20px" />
        <div>
          <div class="current-round__muted">Penalty at stake</div>
          <div class="current-round__value">{{ round.penalty }}</div>
        </div>
      </div>
    </div>

    <div class="current-round__people">
      <div v-for="person in people" :key="person.userId" class="current-round__person">
        <span class="current-round__name">{{ person.name }}</span>
        <span class="current-round__status" :class="`current-round__status--${person.tone}`">
          <q-icon :name="person.icon" size="16px" /> {{ person.label }}
        </span>
      </div>
    </div>

    <q-btn :label="action.label" :icon="action.icon" color="primary" no-caps class="full-width" @click="router.push(action.to)" />
  </q-card>

  <!-- Every other state: one line and a button -->
  <q-card v-else flat class="tf-card current-round current-round--compact">
    <div>
      <div class="text-subtitle1 current-round__title">{{ compact.title }}</div>
      <div class="current-round__muted">{{ compact.hint }}</div>
    </div>
    <q-btn :label="compact.action" color="primary" no-caps @click="router.push({ name: 'round' })" />
  </q-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { findWeighIn, type Round } from '../../services/roundService'
import { formatRoundDate, formatRoundTime, timeLeft } from '../../utils/time'

const props = defineProps<{
  round: Round | null
  myId: string
  myName: string
  partnerId: string
  partnerName: string
  now: Date
}>()

const router = useRouter()

const windowOpen = computed(
  () => !!props.round?.checkinOpensAt && props.now.getTime() >= new Date(props.round.checkinOpensAt).getTime()
)

// Share of the round already gone, for the progress bar.
const elapsed = computed(() => {
  const r = props.round
  if (!r?.startsAt || !r.endsAt) return 0
  const start = new Date(r.startsAt).getTime()
  const end = new Date(r.endsAt).getTime()
  return Math.min(1, Math.max(0, (props.now.getTime() - start) / (end - start)))
})

type Tone = 'done' | 'waiting' | 'todo'

function statusFor(userId: string): { label: string; icon: string; tone: Tone } {
  const r = props.round!
  const end = findWeighIn(r, userId, 'end')
  const start = findWeighIn(r, userId, 'start')

  if (end) return { label: `Checked in · ${end.weightKg} kg`, icon: 'check_circle', tone: 'done' }
  if (windowOpen.value) return { label: 'Not checked in yet', icon: 'schedule', tone: 'todo' }
  if (!start) return { label: 'Start weight missing', icon: 'error_outline', tone: 'todo' }
  return {
    label: `Check-in opens ${formatRoundDate(r.checkinOpensAt!, r.timezone)}`,
    icon: 'event',
    tone: 'waiting'
  }
}

const people = computed(() =>
  props.round
    ? [
        { userId: props.myId, name: `${props.myName} (you)`, ...statusFor(props.myId) },
        { userId: props.partnerId, name: props.partnerName, ...statusFor(props.partnerId) }
      ]
    : []
)

// The one thing *I* should do next.
const action = computed(() => {
  const r = props.round!
  const myEnd = findWeighIn(r, props.myId, 'end')
  const myStart = findWeighIn(r, props.myId, 'start')

  if (windowOpen.value && !myEnd) return { label: 'Check in now', icon: 'monitor_weight', to: { name: 'check-in' } }
  if (!myStart && !myEnd) return { label: 'Record my start weight', icon: 'edit', to: { name: 'round' } }
  if (windowOpen.value) return { label: 'Update my check-in', icon: 'monitor_weight', to: { name: 'check-in' } }
  return { label: 'Round details', icon: 'flag', to: { name: 'round' } }
})

const compact = computed(() => {
  const r = props.round
  const me = props.myId

  if (r?.status === 'proposed') {
    return r.proposedBy === me
      ? { title: 'Round proposed', hint: `Waiting for ${props.partnerName} to agree.`, action: 'View' }
      : { title: `${props.partnerName} proposed a round`, hint: 'Agree or suggest changes.', action: 'Review' }
  }

  if (r?.status === 'passed') {
    return { title: 'Round passed 🎉', hint: 'You both made it. Set up the next one?', action: 'See result' }
  }

  if (r?.status === 'failed') {
    const mine = r.partners.find((p) => p.userId === me)
    return mine?.penaltyDoneAt
      ? { title: 'Round failed', hint: 'Your penalty is done. Set up the next round?', action: 'See result' }
      : { title: 'Round failed: you both owe the penalty', hint: r.penalty, action: 'Penalty' }
  }

  return { title: 'No round yet', hint: 'Agree on a target and a penalty together.', action: 'Set up round' }
})
</script>

<style scoped lang="scss">
.current-round {
  display: flex;
  flex-direction: column;
  gap: 14px;

  &--compact {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  &__head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }

  &__title {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__muted {
    font-size: 12px;
    color: $tf-text-secondary;
    word-break: break-word;
  }

  &__countdown {
    text-align: right;
  }

  &__left {
    font-size: 20px;
    font-weight: 700;
    color: $primary;
    white-space: nowrap;
  }

  &__terms {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 24px;
  }

  &__term {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  &__value {
    font-weight: 600;
    color: $tf-text-primary;
    word-break: break-word;
  }

  &__people {
    display: flex;
    flex-direction: column;
    gap: 6px;
    background: $tf-bg;
    border-radius: 8px;
    padding: 10px 12px;
  }

  &__person {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 12px;
    font-size: 13px;
  }

  &__name {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__status {
    display: inline-flex;
    align-items: center;
    gap: 4px;

    &--done {
      color: $positive;
    }

    &--waiting {
      color: $tf-text-secondary;
    }

    &--todo {
      color: $warning;
    }
  }
}
</style>
