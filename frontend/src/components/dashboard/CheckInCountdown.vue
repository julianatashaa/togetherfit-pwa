<template>
  <q-card flat class="tf-card countdown-card">
    <div class="countdown-card__info">
      <div class="text-subtitle1 countdown-card__title">Next Check-In</div>
      <div class="countdown-card__date">{{ formattedDate }}</div>
      <div class="countdown-card__hint">Weigh in every Thursday to keep your streak alive.</div>
    </div>

    <q-circular-progress
      :value="progressValue"
      show-value
      size="72px"
      :thickness="0.18"
      color="primary"
      track-color="grey-3"
      class="countdown-card__ring"
    >
      <div class="countdown-card__days">{{ daysRemaining }}</div>
      <div class="countdown-card__days-label">days</div>
    </q-circular-progress>
  </q-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  nextCheckInDate: string
}>()

const daysRemaining = computed(() => {
  const target = new Date(props.nextCheckInDate)
  target.setHours(0, 0, 0, 0)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diffMs = target.getTime() - today.getTime()
  return Math.max(0, Math.round(diffMs / (1000 * 60 * 60 * 24)))
})

const progressValue = computed(() => ((7 - daysRemaining.value) / 7) * 100)

const formattedDate = computed(() =>
  new Date(props.nextCheckInDate).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric'
  })
)
</script>

<style scoped lang="scss">
.countdown-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;

  &__title {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__date {
    font-size: 18px;
    font-weight: 700;
    color: $primary;
    margin-top: 4px;
  }

  &__hint {
    font-size: 12px;
    color: $tf-text-secondary;
    margin-top: 4px;
    max-width: 220px;
  }

  &__ring {
    flex-shrink: 0;
  }

  &__days {
    font-size: 20px;
    font-weight: 700;
    color: $tf-text-primary;
  }

  &__days-label {
    font-size: 11px;
    color: $tf-text-secondary;
  }
}
</style>
