<template>
  <q-card flat class="tf-card streak-card">
    <div class="text-subtitle1 streak-card__title">Challenge Streak</div>

    <div class="row streak-card__stats">
      <div class="col-4 streak-card__stat">
        <q-icon name="local_fire_department" color="secondary" size="24px" />
        <div class="streak-card__stat-value">{{ successfulWeeks }}</div>
        <div class="streak-card__stat-label">Successful weeks</div>
      </div>
      <div class="col-4 streak-card__stat">
        <q-icon name="warning" :color="failedStreak > 0 ? 'negative' : 'grey-5'" size="24px" />
        <div class="streak-card__stat-value">{{ failedStreak }}</div>
        <div class="streak-card__stat-label">Failed streak</div>
      </div>
      <div class="col-4 streak-card__stat">
        <q-icon name="bolt" color="accent" size="24px" />
        <div class="streak-card__stat-value">Lv.{{ consequenceLevel }}</div>
        <div class="streak-card__stat-label">Consequence</div>
      </div>
    </div>
  </q-card>
</template>

<script setup lang="ts">
defineProps<{
  successfulWeeks: number
  failedStreak: number
  consequenceLevel: number
}>()
</script>

<style scoped lang="scss">
.streak-card {
  display: flex;
  flex-direction: column;
  gap: 16px;

  &__title {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
  }

  &__stat-value {
    font-size: 20px;
    font-weight: 700;
    color: $tf-text-primary;
  }

  &__stat-label {
    font-size: 12px;
    color: $tf-text-secondary;
  }
}
</style>
