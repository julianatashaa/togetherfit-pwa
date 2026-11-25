<template>
  <form class="big-weight" novalidate @submit.prevent="submit">
    <label :for="inputId" class="big-weight__label">{{ label }}</label>
    <div class="big-weight__row">
      <q-btn
        round
        unelevated
        icon="sym_r_remove"
        class="big-weight__step"
        :aria-label="`Decrease by 0.1 kg`"
        :disable="saving"
        @click="nudge(-0.1)"
      />
      <div class="big-weight__field">
        <input
          :id="inputId"
          v-model="text"
          class="big-weight__input"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          :aria-describedby="`${inputId}-hint`"
          :aria-invalid="!!error"
          placeholder="0.0"
          @blur="touched = true"
        />
        <span class="big-weight__unit" aria-hidden="true">kg</span>
      </div>
      <q-btn
        round
        unelevated
        icon="sym_r_add"
        class="big-weight__step"
        :aria-label="`Increase by 0.1 kg`"
        :disable="saving"
        @click="nudge(0.1)"
      />
    </div>
    <div :id="`${inputId}-hint`" class="big-weight__hint" :class="{ 'big-weight__hint--error': showError }" role="status">
      {{ showError ? error : hint }}
    </div>
    <q-btn type="submit" :label="submitLabel" no-caps color="primary" class="full-width big-weight__submit" :loading="saving" />
    <slot />
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

const props = defineProps<{
  label: string
  submitLabel: string
  initialKg?: number | null
  hint?: string
  saving?: boolean
}>()

const emit = defineEmits<{ submit: [weightKg: number] }>()

const inputId = `w-${Math.random().toString(36).slice(2, 8)}`
const text = ref(props.initialKg != null ? props.initialKg.toFixed(1) : '')
const touched = ref(false)

const value = computed(() => Number(text.value.replace(',', '.')))
const error = computed(() => {
  if (!text.value.trim()) return 'Enter your weight.'
  if (!Number.isFinite(value.value) || value.value < 20 || value.value > 400) return 'Enter a weight between 20 and 400 kg.'
  return ''
})
const showError = computed(() => touched.value && !!error.value)

function nudge(delta: number) {
  const base = Number.isFinite(value.value) && value.value > 0 ? value.value : props.initialKg ?? 70
  text.value = Math.max(20, Math.min(400, base + delta)).toFixed(1)
}

function submit() {
  touched.value = true
  if (error.value) return
  emit('submit', Math.round(value.value * 100) / 100)
}
</script>

<style scoped lang="scss">
.big-weight {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;

  &__label {
    font-weight: 800;
    font-size: 15px;
    text-align: center;
  }

  &__row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }

  &__step {
    width: 48px;
    height: 48px;
    background: $tf-coral-soft;
    color: $tf-coral-text;
    flex-shrink: 0;
  }

  &__field {
    display: flex;
    align-items: baseline;
    gap: 6px;
    background: $tf-bg;
    border: 2px solid $tf-line;
    border-radius: 20px;
    padding: 8px 16px;
    min-width: 0;

    &:focus-within {
      border-color: $primary;
    }
  }

  &__input {
    width: 4.2ch;
    border: none;
    outline: none;
    background: transparent;
    font-family: inherit;
    font-size: 44px;
    font-weight: 800;
    color: $tf-text-primary;
    text-align: center;
    font-variant-numeric: tabular-nums;
    min-width: 0;
  }

  &__unit {
    font-size: 18px;
    font-weight: 800;
    color: $tf-text-secondary;
  }

  &__hint {
    min-height: 20px;
    text-align: center;
    font-size: 13px;
    color: $tf-text-secondary;

    &--error {
      color: $negative;
      font-weight: 700;
    }
  }

  &__submit {
    min-height: 52px;
    font-size: 17px;
  }
}
</style>
