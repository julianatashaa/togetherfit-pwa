<template>
  <section class="next-step" :class="`next-step--${step.tone}`" aria-live="polite">
    <div class="next-step__top">
      <span class="next-step__eyebrow">{{ step.eyebrow }}</span>
      <span v-if="countdown" class="next-step__countdown">
        <q-icon name="sym_r_schedule" size="16px" aria-hidden="true" />
        {{ countdown }}
      </span>
    </div>

    <h2 class="next-step__title">{{ step.title }}</h2>
    <p v-if="step.kind === 'owe-penalty'" class="next-step__penalty">{{ step.body }}</p>
    <p v-else class="next-step__body">{{ step.body }}</p>

    <q-btn
      :label="step.action.label"
      :icon="step.action.icon"
      no-caps
      unelevated
      class="next-step__cta"
      :loading="busy"
      @click="onAction"
    />
    <q-btn
      v-if="step.secondary"
      flat
      no-caps
      :label="step.secondary.label"
      class="next-step__secondary"
      :to="{ name: step.secondary.to }"
    />
  </section>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import type { NextStep } from '../../utils/nextStep'

const props = defineProps<{ step: NextStep; countdown?: string | null; busy?: boolean }>()
const emit = defineEmits<{ remind: [] }>()
const router = useRouter()

function onAction() {
  if (props.step.action.remind) emit('remind')
  else if (props.step.action.to) router.push({ name: props.step.action.to })
}
</script>

<style scoped lang="scss">
.next-step {
  border-radius: 24px;
  padding: 20px;
  color: #fff;
  display: flex;
  flex-direction: column;
  gap: 8px;
  animation: next-step-in 0.35s ease-out both;

  &--coral {
    background: $primary;
  }

  &--mint {
    background: $secondary;
  }

  &--berry {
    background: $negative;
  }

  &__top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  &__eyebrow,
  &__countdown {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: rgba(255, 255, 255, 0.18);
    padding: 5px 11px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 800;
  }

  &__countdown {
    font-variant-numeric: tabular-nums;
  }

  &__title {
    margin: 4px 0 0;
    font-size: 26px;
    font-weight: 800;
    line-height: 1.15;
  }

  &__body {
    margin: 0;
    font-size: 15px;
    line-height: 1.45;
  }

  &__penalty {
    margin: 2px 0;
    background: rgba(255, 255, 255, 0.16);
    border-radius: 16px;
    padding: 12px 14px;
    font-size: 22px;
    font-weight: 800;
    word-break: break-word;
  }

  &__cta {
    margin-top: 6px;
    min-height: 52px;
    background: #fff;
    font-size: 17px;
  }

  &--coral &__cta {
    color: $primary;
  }

  &--mint &__cta {
    color: $secondary;
  }

  &--berry &__cta {
    color: $negative;
  }

  &__secondary {
    color: #fff;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}

@keyframes next-step-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
