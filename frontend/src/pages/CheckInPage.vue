<template>
  <div class="checkin-page flex flex-center column">
    <q-card flat class="tf-card checkin-page__card">
      <div v-if="loading" class="checkin-page__status">
        <q-spinner color="primary" size="32px" />
      </div>

      <template v-else-if="error">
        <q-icon name="error_outline" color="negative" size="32px" />
        <div class="text-negative q-mt-sm">{{ error }}</div>
        <q-btn flat label="Back to dashboard" color="primary" class="q-mt-md" @click="goToDashboard" />
      </template>

      <template v-else-if="alreadyCheckedIn">
        <div class="text-h6">You're all set</div>
        <div class="checkin-page__subtitle">You've already checked in for this week. See you next Thursday.</div>
        <q-btn label="Back to dashboard" color="primary" class="full-width q-mt-lg" @click="goToDashboard" />
      </template>

      <template v-else>
        <div class="text-h6">Weekly check-in</div>
        <div class="checkin-page__subtitle">Log this week's weight to keep your streak alive.</div>

        <q-form @submit.prevent="handleSubmit" class="q-gutter-md q-mt-md">
          <q-input
            v-model="weight"
            label="Current weight (kg)"
            type="number"
            step="0.1"
            dense
            :rules="[requiredRule, weightRangeRule]"
          />

          <q-btn type="submit" label="Save check-in" color="primary" class="full-width" :loading="submitting" />
        </q-form>

        <div v-if="submitError" class="text-negative q-mt-md">{{ submitError }}</div>
      </template>
    </q-card>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useCheckIn } from '../composables/useCheckIn'
import { requiredRule, weightRangeRule } from '../utils/validationRules'

const weight = ref('')
const submitError = ref('')

const { loading, submitting, error, alreadyCheckedIn, load, submitCheckIn, goToDashboard } = useCheckIn()

async function handleSubmit() {
  submitError.value = ''

  try {
    await submitCheckIn(Number(weight.value))
  } catch (err: any) {
    submitError.value = err.message || 'Unable to save your check-in.'
  }
}

onMounted(load)
</script>

<style scoped lang="scss">
.checkin-page {
  min-height: 100vh;
  padding: 24px;

  &__card {
    width: 100%;
    max-width: 420px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  &__status {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 24px 0;
  }

  &__subtitle {
    color: $tf-text-secondary;
    font-size: 13px;
    margin-top: 4px;
  }

  .q-form {
    width: 100%;
    text-align: left;
  }
}
</style>
