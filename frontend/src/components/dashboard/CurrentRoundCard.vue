<template>
  <!-- The running round at a glance: goal, penalty at stake, countdown,
       both partners' status. (The next action lives in the hero card.) -->
  <section v-if="round && round.status === 'active'" class="tf-card current-round" aria-labelledby="current-round-title">
    <div class="current-round__head">
      <div>
        <h2 id="current-round-title" class="current-round__title">This round</h2>
        <div class="current-round__muted">{{ round.period === 'weekly' ? 'Weekly' : 'Monthly' }} · same target for both</div>
      </div>
      <div class="current-round__countdown">
        <div class="current-round__left">{{ timeLeft(round.endsAt!, now) }}</div>
        <div class="current-round__muted">ends {{ formatRoundTime(round.endsAt!, round.timezone) }}</div>
      </div>
    </div>

    <q-linear-progress
      :value="elapsed"
      rounded
      size="8px"
      color="primary"
      track-color="grey-3"
      :aria-label="`Round ${Math.round(elapsed * 100)}% done`"
    />

    <div class="current-round__terms">
      <div class="current-round__term">
        <div class="current-round__muted">Goal</div>
        <div class="current-round__value">Lose {{ round.targetKg }} kg each</div>
      </div>
      <div class="current-round__term">
        <div class="current-round__muted">Penalty at stake</div>
        <div class="current-round__value">{{ round.penalty }}</div>
      </div>
    </div>

    <ul class="current-round__people">
      <li v-for="person in people" :key="person.userId" class="current-round__person">
        <PersonAvatar :name="person.name" :photo-url="person.photo" :size="32" :tone="person.tone" />
        <span class="current-round__name">{{ person.label }}</span>
        <span class="current-round__status" :class="`current-round__status--${person.statusTone}`">
          <q-icon :name="person.icon" size="16px" aria-hidden="true" />
          {{ person.status }}
        </span>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { UserProfile } from '@shared/types/user'
import { findWeighIn, type Round } from '../../services/roundService'
import { formatRoundDate, formatRoundTime, timeLeft } from '../../utils/time'
import PersonAvatar from '../shell/PersonAvatar.vue'

const props = defineProps<{
  round: Round | null
  me: UserProfile | null
  partner: UserProfile | null
  now: Date
}>()

const windowOpen = computed(
  () => !!props.round?.checkinOpensAt && props.now.getTime() >= new Date(props.round.checkinOpensAt).getTime()
)

const elapsed = computed(() => {
  const r = props.round
  if (!r?.startsAt || !r.endsAt) return 0
  const start = new Date(r.startsAt).getTime()
  const end = new Date(r.endsAt).getTime()
  return Math.min(1, Math.max(0, (props.now.getTime() - start) / (end - start)))
})

function statusFor(userId: string) {
  const r = props.round!
  const end = findWeighIn(r, userId, 'end')
  const start = findWeighIn(r, userId, 'start')

  if (end) return { status: `Checked in · ${end.weightKg} kg`, icon: 'sym_r_check_circle', statusTone: 'done' }
  if (windowOpen.value) return { status: 'Not checked in yet', icon: 'sym_r_schedule', statusTone: 'todo' }
  if (!start) return { status: 'Start weight missing', icon: 'sym_r_error', statusTone: 'todo' }
  return { status: `Check-in opens ${formatRoundDate(r.checkinOpensAt!, r.timezone)}`, icon: 'sym_r_event', statusTone: 'waiting' }
}

const people = computed(() => {
  if (!props.round || !props.me) return []
  const list: { profile: UserProfile; label: string; tone: 'coral' | 'mint' }[] = [
    { profile: props.me, label: `${props.me.name || 'You'} (you)`, tone: 'coral' }
  ]
  if (props.partner) list.push({ profile: props.partner, label: props.partner.name || 'Your partner', tone: 'mint' as const })
  return list.map((p) => ({
    userId: p.profile.id,
    name: p.profile.name,
    photo: p.profile.avatarUrl,
    label: p.label,
    tone: p.tone,
    ...statusFor(p.profile.id)
  }))
})
</script>

<style scoped lang="scss">
.current-round {
  display: flex;
  flex-direction: column;
  gap: 14px;

  &__head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }

  &__title {
    margin: 0;
    font-size: 18px;
    font-weight: 800;
  }

  &__muted {
    font-size: 13px;
    color: $tf-text-secondary;
    word-break: break-word;
  }

  &__countdown {
    text-align: right;
  }

  &__left {
    font-size: 20px;
    font-weight: 800;
    color: $primary;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  &__terms {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  &__term {
    background: $tf-bg;
    border-radius: 14px;
    padding: 10px 12px;
  }

  &__value {
    font-weight: 800;
    word-break: break-word;
  }

  &__people {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__person {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  &__name {
    flex: 1;
    font-weight: 700;
  }

  &__status {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 13px;
    font-weight: 800;
    padding: 5px 10px;
    border-radius: 999px;

    &--done {
      background: $tf-mint-soft;
      color: $secondary;
    }

    &--waiting {
      background: #f6efea;
      color: $tf-text-secondary;
    }

    &--todo {
      background: $tf-sunny-soft;
      color: $tf-sunny-text;
    }
  }
}
</style>
