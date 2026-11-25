<template>
  <form class="tf-card profile-edit" novalidate @submit.prevent="save">
    <div class="profile-edit__photo">
      <PersonAvatar :name="name" :photo-url="previewUrl ?? me?.avatarUrl" :size="96" tone="coral" />
      <label class="profile-edit__photo-btn">
        <q-icon name="sym_r_photo_camera" size="20px" aria-hidden="true" />
        <span>{{ me?.avatarUrl || previewUrl ? 'Change photo' : 'Add a photo' }}</span>
        <input type="file" accept="image/*" class="profile-edit__file" @change="pickPhoto" />
      </label>
      <p v-if="photoError" class="profile-edit__error" role="alert">{{ photoError }}</p>
    </div>

    <q-input
      v-model="name"
      label="Your name"
      outlined
      maxlength="40"
      :error="!!nameError && touched"
      :error-message="nameError"
      @blur="touched = true"
    />

    <q-input
      v-model="goal"
      label="Goal weight (kg)"
      outlined
      inputmode="decimal"
      :error="!!goalError && touched"
      :error-message="goalError"
      @blur="touched = true"
    />

    <div class="profile-edit__locked">
      <q-icon name="sym_r_lock" size="20px" aria-hidden="true" />
      <div>
        <div class="profile-edit__locked-label">Starting weight · {{ me?.startingWeight ?? '–' }} kg</div>
        <div class="profile-edit__muted">This stays fixed: your progress, chart and the 5 kg achievement are measured from it.</div>
      </div>
    </div>

    <p v-if="saveError" class="profile-edit__error" role="alert">{{ saveError }}</p>

    <q-btn type="submit" label="Save changes" no-caps color="primary" class="full-width" :loading="saving" />
    <q-btn flat no-caps label="Cancel" color="grey-8" class="full-width" :disable="saving" :to="{ name: 'profile' }" />
  </form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'
import { updateProfile } from '../services/profileService'
import { uploadAvatar } from '../services/avatarService'
import { friendlyError } from '../utils/friendlyError'
import PersonAvatar from '../components/shell/PersonAvatar.vue'

const MAX_PHOTO_MB = 5

const $q = useQuasar()
const router = useRouter()
const authStore = useAuthStore()
const profileStore = useProfileStore()

const me = computed(() => profileStore.profile)
const name = ref(me.value?.name ?? '')
const goal = ref(me.value?.goalWeight != null ? String(me.value.goalWeight) : '')
const photo = ref<File | null>(null)
const previewUrl = ref<string | null>(null)
const photoError = ref('')
const saveError = ref('')
const saving = ref(false)
const touched = ref(false)

const nameError = computed(() => (name.value.trim() ? '' : 'Please enter your name.'))
const goalError = computed(() => {
  const g = Number(goal.value.replace(',', '.'))
  if (!goal.value.trim() || !Number.isFinite(g)) return 'Enter your goal weight in kg.'
  if (g < 20 || g > 400) return 'Enter a weight between 20 and 400 kg.'
  const start = me.value?.startingWeight
  if (start != null && g >= start) return `Your goal should be below your starting weight (${start} kg).`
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
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  photo.value = file
  previewUrl.value = URL.createObjectURL(file)
}

async function save() {
  touched.value = true
  saveError.value = ''
  if (nameError.value || goalError.value || !authStore.user) return

  saving.value = true
  try {
    const avatarUrl = photo.value ? await uploadAvatar(authStore.user.id, photo.value) : undefined
    const updated = await updateProfile(authStore.user.id, {
      name: name.value.trim(),
      goalWeightKg: Math.round(Number(goal.value.replace(',', '.')) * 100) / 100,
      avatarUrl
    })
    profileStore.setProfile(updated)
    $q.notify({ message: 'Profile saved', color: 'dark', icon: 'sym_r_check_circle' })
    router.push({ name: 'profile' })
  } catch (err) {
    saveError.value = friendlyError(err, "We couldn't save your profile. Please try again.")
  } finally {
    saving.value = false
  }
}

onBeforeUnmount(() => {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
})
</script>

<style scoped lang="scss">
.profile-edit {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  margin-top: 4px;

  &__photo {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    margin-bottom: 6px;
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

  // Visually hidden but focusable: the label is the visible control.
  &__file {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  &__locked {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    background: $tf-bg;
    border-radius: 14px;
    padding: 12px;
    color: $tf-text-secondary;
  }

  &__locked-label {
    font-weight: 800;
    color: $tf-text-primary;
  }

  &__muted {
    font-size: 13px;
    line-height: 1.4;
  }

  &__error {
    margin: 0;
    color: $negative;
    font-weight: 700;
  }
}
</style>
