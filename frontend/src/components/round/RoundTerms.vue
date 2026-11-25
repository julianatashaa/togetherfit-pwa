<template>
  <div class="round-terms">
    <div class="round-terms__row">
      <q-icon aria-hidden="true" name="sym_r_event" color="primary" size="20px" />
      <div>
        <div class="round-terms__label">Length</div>
        <div class="round-terms__value">{{ periodLabel(settings.period) }}</div>
      </div>
    </div>
    <div class="round-terms__row">
      <q-icon aria-hidden="true" name="sym_r_trending_down" color="secondary" size="20px" />
      <div>
        <div class="round-terms__label">Target (each of you)</div>
        <div class="round-terms__value">Lose {{ settings.targetKg }} kg</div>
      </div>
    </div>
    <div class="round-terms__row">
      <q-icon aria-hidden="true" name="sym_r_gavel" color="accent" size="20px" />
      <div>
        <div class="round-terms__label">Penalty if the team fails</div>
        <div class="round-terms__value">{{ settings.penalty }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { periodLabel, type RoundSettings } from '../../services/roundService'

defineProps<{ settings: RoundSettings }>()
</script>

<style scoped lang="scss">
.round-terms {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: $tf-bg;
  border-radius: 8px;
  padding: 14px 16px;
  text-align: left;

  &__row {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  &__label {
    font-size: 12px;
    color: $tf-text-secondary;
  }

  &__value {
    font-weight: 600;
    color: $tf-text-primary;
    word-break: break-word;
  }
}
</style>
