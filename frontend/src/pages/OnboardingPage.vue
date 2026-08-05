<template>
  <div class="onboarding-page flex flex-center column">
    <q-card flat class="tf-card onboarding-page__card">
      <div class="text-h6">Set up your profile</div>
      <div class="onboarding-page__subtitle">Tell us where you're starting and where you're headed.</div>

      <q-form @submit.prevent="handleSubmit" class="q-gutter-md q-mt-md">
        <div class="onboarding-page__avatar">
          <q-avatar size="72px" color="grey-3">
            <img v-if="avatarPreview" :src="avatarPreview" />
            <q-icon v-else name="person" size="36px" color="grey-7" />
          </q-avatar>
          <q-file
            v-model="avatarFile"
            label="Avatar (optional)"
            accept="image/*"
            dense
            clearable
            class="onboarding-page__avatar-input"
            @update:model-value="onAvatarChange"
          >
            <template #prepend>
              <q-icon name="photo_camera" />
            </template>
          </q-file>
        </div>

        <q-input v-model="name" label="Name" dense :rules="[requiredRule]" />

        <q-input
          v-model="startingWeight"
          label="Starting weight (kg)"
          type="number"
          step="0.1"
          dense
          :rules="[requiredRule, weightRangeRule]"
        />

        <q-input
          v-model="goalWeight"
          label="Goal weight (kg)"
          type="number"
          step="0.1"
          dense
          :rules="[requiredRule, weightRangeRule, goalBelowStartingRule]"
        />

        <q-btn type="submit" label="Save and continue" color="primary" class="full-width" :loading="loading" />
      </q-form>

      <div v-if="error" class="text-negative q-mt-md">{{ error }}</div>
    </q-card>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useOnboarding } from '../composables/useOnboarding'

const name = ref('')
const startingWeight = ref('')
const goalWeight = ref('')
const avatarFile = ref<File | null>(null)
const avatarPreview = ref('')
const error = ref('')
const loading = ref(false)

const { completeOnboarding } = useOnboarding()

const requiredRule = (val: string) => (val !== null && val !== undefined && val !== '') || 'Required'

const weightRangeRule = (val: string) => {
  const n = Number(val)
  return (n >= 20 && n <= 400) || 'Enter a realistic weight in kg'
}

const goalBelowStartingRule = (val: string) =>
  startingWeight.value === '' ||
  Number(val) < Number(startingWeight.value) ||
  'Goal weight should be less than starting weight'

function onAvatarChange(file: File | null) {
  if (avatarPreview.value) {
    URL.revokeObjectURL(avatarPreview.value)
  }
  avatarPreview.value = file ? URL.createObjectURL(file) : ''
}

async function handleSubmit() {
  loading.value = true
  error.value = ''

  try {
    await completeOnboarding({
      name: name.value.trim(),
      startingWeightKg: Number(startingWeight.value),
      goalWeightKg: Number(goalWeight.value),
      avatarFile: avatarFile.value
    })
  } catch (err: any) {
    error.value = err.message || 'Unable to save your profile.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped lang="scss">
.onboarding-page {
  min-height: 100vh;
  padding: 24px;

  &__card {
    width: 100%;
    max-width: 420px;
    display: flex;
    flex-direction: column;
  }

  &__subtitle {
    color: $tf-text-secondary;
    font-size: 13px;
    margin-top: 4px;
  }

  &__avatar {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  &__avatar-input {
    flex: 1;
  }
}
</style>
