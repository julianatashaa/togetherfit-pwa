<template>
  <q-form class="weight-form" @submit.prevent="emit('submit', Number(weight))">
    <q-input
      v-model="weight"
      :label="label"
      type="number"
      step="0.1"
      dense
      autofocus
      :hint="hint"
      :rules="[requiredRule, weightRangeRule]"
    />
    <q-btn type="submit" :label="submitLabel" color="primary" class="full-width q-mt-md" :loading="saving" />
    <slot />
  </q-form>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { requiredRule, weightRangeRule } from '../../utils/validationRules'

const props = defineProps<{
  label: string
  submitLabel: string
  initialKg?: number | null
  hint?: string
  saving?: boolean
}>()

const emit = defineEmits<{ submit: [weightKg: number] }>()

const weight = ref(props.initialKg ? String(props.initialKg) : '')
</script>

<style scoped lang="scss">
.weight-form {
  width: 100%;
  text-align: left;
}
</style>
