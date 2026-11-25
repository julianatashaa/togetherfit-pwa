<template>
  <q-card flat class="tf-card weight-card">
    <div class="weight-card__header">
      <div class="weight-card__who">
        <PersonAvatar :name="personName" :photo-url="photoUrl" :size="32" :tone="tone ?? 'coral'" />
        <div class="text-subtitle1 weight-card__name">{{ personName }}</div>
      </div>
      <span class="weight-card__badge" :aria-label="`${progressPercent}% of the way to the goal`">{{ progressPercent }}%</span>
    </div>

    <div class="row weight-card__stats">
      <div class="col-4 weight-card__stat">
        <div class="weight-card__stat-label">Starting</div>
        <div class="weight-card__stat-value">{{ startingWeight }} kg</div>
      </div>
      <div class="col-4 weight-card__stat">
        <div class="weight-card__stat-label">Current</div>
        <div class="weight-card__stat-value weight-card__stat-value--highlight">{{ currentWeight }} kg</div>
      </div>
      <div class="col-4 weight-card__stat">
        <div class="weight-card__stat-label">Goal</div>
        <div class="weight-card__stat-value">{{ goalWeight }} kg</div>
      </div>
    </div>

    <q-linear-progress
      :value="progressRatio"
      rounded
      size="10px"
      color="secondary"
      track-color="grey-3"
      :aria-label="`${personName}: ${progressPercent}% of the way to the goal`"
      class="weight-card__progress"
    />

    <div class="weight-card__lost">
      <q-icon aria-hidden="true" name="sym_r_trending_down" color="secondary" size="18px" />
      {{ totalLost }} kg lost so far
    </div>
  </q-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import PersonAvatar from '../shell/PersonAvatar.vue'

const props = defineProps<{
  personName: string
  startingWeight: number
  currentWeight: number
  goalWeight: number
  photoUrl?: string | null
  tone?: 'coral' | 'mint'
}>()

const totalLost = computed(() => Math.max(0, +(props.startingWeight - props.currentWeight).toFixed(1)))

const progressRatio = computed(() => {
  const totalToLose = props.startingWeight - props.goalWeight
  if (totalToLose <= 0) return 0
  const lost = props.startingWeight - props.currentWeight
  return Math.min(1, Math.max(0, lost / totalToLose))
})

const progressPercent = computed(() => Math.round(progressRatio.value * 100))

</script>

<style scoped lang="scss">
.weight-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  &__who {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  &__badge {
    background: $tf-sunny-soft;
    color: $tf-sunny-text;
    font-weight: 800;
    font-size: 13px;
    padding: 4px 10px;
    border-radius: 999px;
  }

  &__name {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__stat {
    text-align: center;
  }

  &__stat-label {
    font-size: 12px;
    color: $tf-text-secondary;
  }

  &__stat-value {
    font-weight: 600;
    color: $tf-text-primary;

    &--highlight {
      color: $secondary;
    }
  }

  &__progress {
    margin-top: 4px;
  }

  &__lost {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: $tf-text-secondary;
  }
}
</style>
