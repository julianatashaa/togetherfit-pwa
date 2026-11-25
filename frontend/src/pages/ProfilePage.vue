<template>
  <div class="profile-page">
    <section class="tf-card profile-page__me" aria-label="You">
      <PersonAvatar :name="me?.name" :photo-url="me?.avatarUrl" :size="72" tone="coral" />
      <div class="profile-page__who">
        <h2 class="profile-page__name">{{ me?.name || 'You' }}</h2>
        <div v-if="email" class="profile-page__muted">{{ email }}</div>
      </div>
    </section>

    <section class="tf-card profile-page__list" aria-label="Details">
      <div class="profile-page__row">
        <q-icon name="sym_r_flag" size="22px" color="primary" />
        <div class="profile-page__row-text">
          <div class="profile-page__label">Goal weight</div>
          <div class="profile-page__value">{{ me?.goalWeight != null ? `${me.goalWeight} kg` : 'Not set' }}</div>
        </div>
      </div>
      <div class="profile-page__row">
        <q-icon name="sym_r_scale" size="22px" color="primary" />
        <div class="profile-page__row-text">
          <div class="profile-page__label">Starting weight</div>
          <div class="profile-page__value">{{ me?.startingWeight != null ? `${me.startingWeight} kg` : 'Not set' }}</div>
        </div>
      </div>
      <div class="profile-page__row">
        <PersonAvatar :name="partner?.name" :photo-url="partner?.avatarUrl" :size="28" tone="mint" />
        <div class="profile-page__row-text">
          <div class="profile-page__label">Partner</div>
          <div class="profile-page__value">{{ partner?.name || 'Your partner' }}</div>
        </div>
      </div>
      <div class="profile-page__row">
        <q-icon name="sym_r_schedule" size="22px" color="primary" />
        <div class="profile-page__row-text">
          <div class="profile-page__label">Couple time zone</div>
          <div class="profile-page__value">{{ timezoneLabel }}</div>
          <div class="profile-page__muted">Round deadlines use this time zone for both of you.</div>
        </div>
      </div>
    </section>

    <q-btn
      no-caps
      icon="sym_r_edit"
      label="Edit profile"
      color="primary"
      class="full-width"
      :to="{ name: 'profile-edit' }"
    />

    <InstallCard variant="row" />

    <router-link :to="{ name: 'achievements' }" class="tf-card profile-page__ach">
      <q-icon name="sym_r_military_tech" size="26px" color="accent" aria-hidden="true" />
      <span class="profile-page__ach-text">
        <span class="profile-page__value">Achievements</span>
        <span class="profile-page__muted">See what you've unlocked</span>
      </span>
      <q-icon name="sym_r_chevron_right" size="24px" aria-hidden="true" />
    </router-link>

    <q-btn
      outline
      no-caps
      icon="sym_r_logout"
      label="Log out"
      color="primary"
      class="full-width"
      :loading="signingOut"
      @click="handleSignOut"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'
import { useAuthStore } from '../stores/auth'
import { useProfileStore } from '../stores/profile'
import { useCoupleStore } from '../stores/couple'
import { getCoupleTimezone } from '../services/coupleService'
import { DEFAULT_TIMEZONE } from '../utils/time'
import PersonAvatar from '../components/shell/PersonAvatar.vue'
import InstallCard from '../components/pwa/InstallCard.vue'

const { signOut } = useAuth()
const authStore = useAuthStore()
const profileStore = useProfileStore()
const coupleStore = useCoupleStore()

const me = computed(() => profileStore.profile)
const partner = computed(() => coupleStore.partner)
const email = computed(() => authStore.user?.email ?? '')
const timezone = ref<string | null>(null)
const signingOut = ref(false)

// "Asia/Kuala_Lumpur" -> "Kuala Lumpur (MYT)"
const timezoneLabel = computed(() => {
  const tz = timezone.value || DEFAULT_TIMEZONE
  const city = tz.split('/').pop()?.replace(/_/g, ' ') ?? tz
  try {
    const short = new Intl.DateTimeFormat('en-MY', { timeZone: tz, timeZoneName: 'short' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value
    return short ? `${city} (${short})` : city
  } catch {
    return city
  }
})

async function handleSignOut() {
  signingOut.value = true
  try {
    await signOut()
  } finally {
    signingOut.value = false
  }
}

onMounted(async () => {
  if (coupleStore.coupleId) {
    timezone.value = await getCoupleTimezone(coupleStore.coupleId).catch(() => null)
  }
})
</script>

<style scoped lang="scss">
.profile-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 4px;

  &__me {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  &__name {
    margin: 0;
    font-size: 22px;
    font-weight: 800;
    line-height: 1.2;
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  &__row {
    display: flex;
    align-items: flex-start;
    gap: 14px;
  }

  &__row-text {
    flex: 1;
    min-width: 0;
  }

  &__label {
    font-size: 13px;
    font-weight: 700;
    color: $tf-text-secondary;
  }

  &__value {
    font-size: 16px;
    font-weight: 800;
  }

  &__muted {
    font-size: 13px;
    color: $tf-text-secondary;
  }

  &__ach {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 64px;
    color: inherit;
    text-decoration: none;
  }

  &__ach-text {
    flex: 1;
    display: flex;
    flex-direction: column;
  }
}
</style>
