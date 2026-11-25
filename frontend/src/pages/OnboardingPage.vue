<template>
  <div class="onboarding">
    <div class="onboarding__brand">
      <img :src="APP_LOGO" alt="" class="onboarding__logo" />
      <span>TogetherFit</span>
    </div>

    <ol class="onboarding__dots" aria-label="Setup steps">
      <li
        v-for="n in 3"
        :key="n"
        :class="{ 'onboarding__dot--on': n <= step }"
        class="onboarding__dot"
        :aria-current="n === step ? 'step' : undefined"
      >
        <span class="sr-only">Step {{ n }} of 3</span>
      </li>
    </ol>

    <!-- Step 1: who you are -->
    <form v-if="step === 1" class="tf-card onboarding__card" novalidate @submit.prevent="nextFromStep1">
      <h1 class="onboarding__title">Hi there! What should we call you?</h1>
      <p class="onboarding__muted">Your partner will see your name and photo.</p>

      <div class="onboarding__photo">
        <PersonAvatar :name="name" :photo-url="avatarPreview" :size="88" tone="coral" />
        <label class="onboarding__photo-btn">
          <q-icon name="sym_r_photo_camera" size="20px" aria-hidden="true" />
          <span>{{ avatarPreview ? 'Change photo' : 'Add a photo (optional)' }}</span>
          <input type="file" accept="image/*" class="onboarding__file" @change="pickPhoto" />
        </label>
        <p v-if="photoError" class="onboarding__error" role="alert">{{ photoError }}</p>
      </div>

      <q-input
        v-model="name"
        label="Your name"
        outlined
        maxlength="40"
        autofocus
        :error="touched1 && !name.trim()"
        error-message="Please enter your name."
      />
      <q-btn type="submit" label="Next" icon-right="sym_r_arrow_forward" no-caps color="primary" class="full-width" />
    </form>

    <!-- Step 2: where you start and where you're headed -->
    <form v-else-if="step === 2" class="tf-card onboarding__card" novalidate @submit.prevent="save">
      <h1 class="onboarding__title">Where are you starting, {{ name.trim() }}?</h1>
      <p class="onboarding__muted">Your starting weight is the baseline for your progress, so use today's weight.</p>

      <q-input
        v-model="startingWeight"
        label="Starting weight (kg)"
        outlined
        inputmode="decimal"
        :error="touched2 && !!startError"
        :error-message="startError"
      />
      <q-input
        v-model="goalWeight"
        label="Goal weight (kg)"
        outlined
        inputmode="decimal"
        :error="touched2 && !!goalError"
        :error-message="goalError"
      />

      <p v-if="error" class="onboarding__error" role="alert">{{ error }}</p>

      <q-btn type="submit" label="Save" no-caps color="primary" class="full-width" :loading="loading" />
      <q-btn flat no-caps label="Back" icon="sym_r_arrow_back" color="grey-8" class="full-width" :disable="loading" @click="step = 1" />
    </form>

    <!-- Step 3: done -->
    <section v-else class="tf-card onboarding__card onboarding__card--done">
      <span class="onboarding__done-icon" aria-hidden="true"><q-icon name="sym_r_check" size="40px" /></span>
      <h1 class="onboarding__title">You're all set, {{ name.trim() }}!</h1>
      <p class="onboarding__muted">
        TogetherFit is a team game. Next, pair up with your partner so you can plan your first round together.
      </p>
      <q-btn label="Find my partner" icon-right="sym_r_arrow_forward" no-caps color="primary" class="full-width" @click="continueAfterOnboarding" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useOnboarding } from '../composables/useOnboarding'
import { friendlyError } from '../utils/friendlyError'
import { APP_LOGO } from '../branding'
import PersonAvatar from '../components/shell/PersonAvatar.vue'

const MAX_PHOTO_MB = 5

const step = ref(1)
const name = ref('')
const startingWeight = ref('')
const goalWeight = ref('')
const avatarFile = ref<File | null>(null)
const avatarPreview = ref<string | null>(null)
const photoError = ref('')
const error = ref('')
const loading = ref(false)
const touched1 = ref(false)
const touched2 = ref(false)

const { completeOnboarding, continueAfterOnboarding } = useOnboarding()

const num = (v: string) => Number(v.replace(',', '.'))
const startError = computed(() => {
  const s = num(startingWeight.value)
  if (!startingWeight.value.trim() || !Number.isFinite(s)) return 'Enter your weight in kg.'
  if (s < 20 || s > 400) return 'Enter a weight between 20 and 400 kg.'
  return ''
})
const goalError = computed(() => {
  const g = num(goalWeight.value)
  if (!goalWeight.value.trim() || !Number.isFinite(g)) return 'Enter your goal weight in kg.'
  if (g < 20 || g > 400) return 'Enter a weight between 20 and 400 kg.'
  if (!startError.value && g >= num(startingWeight.value)) return 'Your goal should be below your starting weight.'
  return ''
})

function pickPhoto(event: Event) {
  photoError.value = ''
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (!file.type.startsWith('image/')) {
    photoError.value = 'Please choose an image file.'
    return
  }
  if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
    photoError.value = `Please choose a photo under ${MAX_PHOTO_MB} MB.`
    return
  }
  if (avatarPreview.value) URL.revokeObjectURL(avatarPreview.value)
  avatarFile.value = file
  avatarPreview.value = URL.createObjectURL(file)
}

function nextFromStep1() {
  touched1.value = true
  if (name.value.trim()) step.value = 2
}

async function save() {
  touched2.value = true
  if (startError.value || goalError.value) return

  loading.value = true
  error.value = ''
  try {
    await completeOnboarding({
      name: name.value.trim(),
      startingWeightKg: Math.round(num(startingWeight.value) * 100) / 100,
      goalWeightKg: Math.round(num(goalWeight.value) * 100) / 100,
      avatarFile: avatarFile.value
    })
    step.value = 3
  } catch (err) {
    error.value = friendlyError(err, "We couldn't save your profile. Please try again.")
  } finally {
    loading.value = false
  }
}

onBeforeUnmount(() => {
  if (avatarPreview.value) URL.revokeObjectURL(avatarPreview.value)
})
</script>

<style scoped lang="scss">
.onboarding {
  min-height: 100vh;
  max-width: $tf-shell-max-width;
  margin: 0 auto;
  padding: calc(20px + env(safe-area-inset-top)) 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;

  &__brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 800;
    font-size: 19px;
  }

  &__logo {
    width: 34px;
    height: 34px;
  }

  &__dots {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    gap: 8px;
  }

  &__dot {
    flex: 1;
    height: 6px;
    border-radius: 999px;
    background: $tf-line;

    &--on {
      background: $primary;
    }
  }

  &__card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 22px 20px;

    &--done {
      align-items: center;
      text-align: center;
    }
  }

  &__title {
    margin: 0;
    font-size: 24px;
    font-weight: 800;
    line-height: 1.2;
  }

  &__muted {
    margin: 0;
    color: $tf-text-secondary;
    line-height: 1.5;
  }

  &__photo {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    margin: 6px 0;
  }

  &__photo-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    background: $tf-coral-soft;
    color: $tf-coral-text;
    font-weight: 800;
    cursor: pointer;

    &:focus-within {
      outline: 3px solid rgba($primary, 0.45);
      outline-offset: 2px;
    }
  }

  &__file {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  &__done-icon {
    width: 72px;
    height: 72px;
    border-radius: 50%;
    background: $tf-mint-soft;
    color: $secondary;
    display: grid;
    place-items: center;
  }

  &__error {
    margin: 0;
    color: $negative;
    font-weight: 700;
  }
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
