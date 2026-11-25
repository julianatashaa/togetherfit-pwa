<template>
  <ol class="round-steps" aria-label="Round progress">
    <li
      v-for="(s, i) in steps"
      :key="s.label"
      class="round-steps__step"
      :class="`round-steps__step--${s.state}`"
      :aria-current="s.state === 'current' ? 'step' : undefined"
    >
      <span class="round-steps__dot" aria-hidden="true">
        <q-icon v-if="s.state === 'done'" name="sym_r_check" size="16px" />
        <span v-else>{{ i + 1 }}</span>
      </span>
      <span class="round-steps__label">{{ s.label }}</span>
      <span class="sr-only">{{ s.state === 'done' ? '(done)' : s.state === 'current' ? '(now)' : '' }}</span>
    </li>
  </ol>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Round } from '../../services/roundService'

// Proposed -> Agreed -> Start weights -> Check-in -> Result
const props = defineProps<{ round: Round | null; now: Date }>()

type StepState = 'done' | 'current' | 'todo'

const steps = computed(() => {
  const r = props.round
  const labels = ['Proposed', 'Agreed', 'Start weights', 'Check-in', 'Result']
  let current = 0

  if (r) {
    const startsDone = r.partners.length > 0 && r.partners.every((p) => r.weighIns.some((w) => w.userId === p.userId && w.kind === 'start'))
    const windowOpen = !!r.checkinOpensAt && props.now.getTime() >= new Date(r.checkinOpensAt).getTime()

    if (r.status === 'proposed') current = 1
    else if (r.status === 'active') current = windowOpen ? 3 : startsDone ? 3 : 2
    else current = 5 // finished: everything done
  }

  return labels.map((label, i) => ({
    label,
    state: (i < current ? 'done' : i === current ? 'current' : 'todo') as StepState
  }))
})
</script>

<style scoped lang="scss">
.round-steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
  width: 100%;

  &__step {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
    position: relative;

    // connector line to the previous step
    & + &::before {
      content: '';
      position: absolute;
      top: 13px;
      right: calc(50% + 16px);
      width: calc(100% - 28px);
      height: 3px;
      border-radius: 3px;
      background: $tf-line;
    }

    &--done + &::before,
    &--done + .round-steps__step--current::before {
      background: $tf-mint;
    }
  }

  &__dot {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 13px;
    font-weight: 800;
    background: #fff;
    color: $tf-text-secondary;
    border: 2px solid $tf-line;
  }

  &__step--done &__dot {
    background: $tf-mint;
    border-color: $tf-mint;
    color: #fff;
  }

  &__step--current &__dot {
    background: $primary;
    border-color: $primary;
    color: #fff;
    box-shadow: 0 0 0 4px rgba($primary, 0.15);
  }

  &__label {
    font-size: 11px;
    font-weight: 700;
    line-height: 1.2;
    color: $tf-text-secondary;
  }

  &__step--current &__label {
    color: $tf-text-primary;
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
