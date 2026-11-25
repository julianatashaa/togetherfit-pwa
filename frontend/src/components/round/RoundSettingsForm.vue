<template>
  <q-form class="round-form" @submit.prevent="submit">
    <div class="round-form__label">How long is the round?</div>
    <q-btn-toggle
      v-model="period"
      spread
      no-caps
      unelevated
      toggle-color="primary"
      color="grey-2"
      text-color="grey-9"
      :options="[
        { label: 'Weekly', value: 'weekly' },
        { label: 'Monthly', value: 'monthly' }
      ]"
    />

    <q-input
      v-model="target"
      label="Target weight loss (kg) — same for both of you"
      type="number"
      step="0.1"
      min="0.1"
      max="20"
      dense
      class="q-mt-md"
      :hint="period === 'weekly' ? 'e.g. 0.5 kg a week' : 'e.g. 2 kg a month'"
      :rules="[requiredRule, targetRule]"
    />

    <q-input
      v-model="penalty"
      label="Penalty (if the team fails, you both do it)"
      dense
      maxlength="200"
      class="q-mt-md"
      :rules="[requiredTextRule]"
    />
    <div class="round-form__chips">
      <q-chip
        v-for="idea in PENALTY_IDEAS"
        :key="idea"
        clickable
        dense
        outline
        color="primary"
        @click="penalty = idea"
      >
        {{ idea }}
      </q-chip>
    </div>
    <div v-if="penaltyEditsLeft !== undefined" class="round-form__edits">
      <div>{{ penaltyEditsLabel(penaltyEditsLeft) }}</div>
      <div class="round-form__edits-hint">
        <template v-if="currentPenalty === undefined">
          After you propose, either of you can change the penalty {{ PENALTY_EDIT_LIMIT }} times in total.
        </template>
        <template v-else-if="penaltyChanged">Changing the penalty uses 1 edit, shared between you both.</template>
        <template v-else>Changing only the length or target doesn't use an edit.</template>
      </div>
    </div>

    <q-btn type="submit" :label="submitLabel" color="primary" class="full-width q-mt-lg" :loading="saving" />
    <q-btn
      v-if="cancellable"
      flat
      label="Cancel"
      color="grey-7"
      class="full-width q-mt-sm"
      :disable="saving"
      @click="emit('cancel')"
    />
  </q-form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { RoundPeriod, RoundSettings } from '../../services/roundService'
import { PENALTY_EDIT_LIMIT, penaltyEditsLabel } from '../../utils/penaltyEdits'
import { requiredRule } from '../../utils/validationRules'

const props = defineProps<{
  initial: RoundSettings
  submitLabel: string
  saving?: boolean
  cancellable?: boolean
  // Shows "Penalty edits left: n of 3" (023).
  penaltyEditsLeft?: number
  // When changing an existing proposal: its current penalty, so the form
  // can say whether this submit uses an edit.
  currentPenalty?: string
}>()

const emit = defineEmits<{
  submit: [settings: RoundSettings]
  cancel: []
}>()

const PENALTY_IDEAS = ['Treat to a meal', '30-minute walk', '15-minute massage', 'Do the dishes for a week']

const period = ref<RoundPeriod>(props.initial.period)
const target = ref(String(props.initial.targetKg))
const penalty = ref(props.initial.penalty)

const targetRule = (val: string) => {
  const n = Number(val)
  return (n > 0 && n <= 20) || 'Between 0.1 and 20 kg'
}
const penaltyChanged = computed(
  () => props.currentPenalty !== undefined && penalty.value.trim() !== props.currentPenalty
)
const requiredTextRule =(val: string) => (val ?? '').trim().length > 0 || 'Required'

function submit() {
  emit('submit', { period: period.value, targetKg: Number(target.value), penalty: penalty.value.trim() })
}
</script>

<style scoped lang="scss">
.round-form {
  width: 100%;
  text-align: left;

  &__label {
    font-size: 13px;
    color: $tf-text-secondary;
    margin-bottom: 6px;
  }

  &__edits {
    margin-top: 12px;
    font-size: 13px;
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__edits-hint {
    font-weight: 400;
    font-size: 12px;
    color: $tf-text-secondary;
    margin-top: 2px;
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-top: 4px;
  }
}
</style>
