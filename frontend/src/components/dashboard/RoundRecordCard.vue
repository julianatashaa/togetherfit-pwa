<template>
  <q-card flat class="tf-card record-card">
    <div class="text-subtitle1 record-card__title">Your record together</div>

    <div class="row record-card__stats">
      <div class="col-4 record-card__stat">
        <q-icon aria-hidden="true" name="sym_r_emoji_events" color="secondary" size="24px" />
        <div class="record-card__value">{{ record.passed }}</div>
        <div class="record-card__label">Rounds passed</div>
      </div>
      <div class="col-4 record-card__stat">
        <q-icon aria-hidden="true" name="sym_r_local_fire_department" :color="record.passStreak > 0 ? 'accent' : 'grey-5'" size="24px" />
        <div class="record-card__value">{{ record.passStreak }}</div>
        <div class="record-card__label">Passed in a row</div>
      </div>
      <div class="col-4 record-card__stat">
        <q-icon aria-hidden="true" name="sym_r_gavel" :color="record.failed > 0 ? 'negative' : 'grey-5'" size="24px" />
        <div class="record-card__value">{{ record.failed }}</div>
        <div class="record-card__label">Rounds failed</div>
      </div>
    </div>
  </q-card>
</template>

<script setup lang="ts">
import type { RoundRecord } from '../../services/roundService'

defineProps<{ record: RoundRecord }>()
</script>

<style scoped lang="scss">
.record-card {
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

  &__value {
    font-size: 20px;
    font-weight: 700;
    color: $tf-text-primary;
  }

  &__label {
    font-size: 12px;
    color: $tf-text-secondary;
  }
}
</style>
