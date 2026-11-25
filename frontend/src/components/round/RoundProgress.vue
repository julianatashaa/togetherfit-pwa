<template>
  <div class="round-progress">
    <div class="round-progress__deadline">
      <div>
        <div class="round-progress__label">Round ends</div>
        <div class="round-progress__value">{{ formatRoundTime(round.endsAt!, round.timezone) }}</div>
      </div>
      <q-badge color="primary" class="round-progress__left">{{ timeLeft(round.endsAt!, now) }}</q-badge>
    </div>

    <div class="round-progress__label q-mt-sm">
      <template v-if="windowOpen">Check-in is open now.</template>
      <template v-else>Check-in opens {{ formatRoundTime(round.checkinOpensAt!, round.timezone) }}</template>
    </div>

    <q-separator class="q-my-sm" />

    <div v-for="person in people" :key="person.key" class="round-progress__person">
      <div class="round-progress__name">{{ person.name }}</div>
      <div class="round-progress__status">
        <span>
          Start:
          <template v-if="person.start">
            <b>{{ person.start.weightKg }} kg</b>
            <span v-if="person.start.source !== 'entered'" class="round-progress__muted">
              (weigh-in {{ formatRoundDate(person.start.weighedAt, round.timezone) }})
            </span>
          </template>
          <span v-else class="round-progress__muted">not recorded yet</span>
        </span>
        <span>
          End:
          <template v-if="person.end">
            <q-icon aria-hidden="true" name="sym_r_check_circle" color="positive" size="16px" /> <b>{{ person.end.weightKg }} kg</b>
          </template>
          <span v-else class="round-progress__muted">{{ windowOpen ? 'not checked in yet' : '—' }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Round, RoundWeighIn } from '../../services/roundService'
import { formatRoundDate, formatRoundTime, timeLeft } from '../../utils/time'

const props = defineProps<{
  round: Round
  myName: string
  partnerName: string
  myStart: RoundWeighIn | null
  myEnd: RoundWeighIn | null
  partnerStart: RoundWeighIn | null
  partnerEnd: RoundWeighIn | null
  now: Date
}>()

const windowOpen = computed(
  () => !!props.round.checkinOpensAt && props.now.getTime() >= new Date(props.round.checkinOpensAt).getTime()
)

const people = computed(() => [
  { key: 'me', name: `${props.myName} (you)`, start: props.myStart, end: props.myEnd },
  { key: 'partner', name: props.partnerName, start: props.partnerStart, end: props.partnerEnd }
])
</script>

<style scoped lang="scss">
.round-progress {
  width: 100%;
  background: $tf-bg;
  border-radius: 8px;
  padding: 14px 16px;
  text-align: left;

  &__deadline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__label {
    font-size: 12px;
    color: $tf-text-secondary;
  }

  &__value {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__left {
    padding: 4px 8px;
    white-space: nowrap;
  }

  &__person + &__person {
    margin-top: 8px;
  }

  &__name {
    font-weight: 600;
    font-size: 13px;
    color: $tf-text-primary;
  }

  &__status {
    display: flex;
    flex-wrap: wrap;
    column-gap: 16px;
    font-size: 13px;
    color: $tf-text-primary;
  }

  &__muted {
    color: $tf-text-secondary;
  }
}
</style>
