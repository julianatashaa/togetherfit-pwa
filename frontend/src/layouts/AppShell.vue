<template>
  <div class="app-shell">
    <header class="app-shell__header">
      <q-btn
        v-if="route.meta.backTo"
        flat
        round
        icon="sym_r_arrow_back"
        color="dark"
        aria-label="Back"
        @click="goBack"
      />
      <router-link v-else :to="{ name: 'home' }" class="app-shell__brand" aria-label="TogetherFit home">
        <span class="app-shell__logo" aria-hidden="true"><q-icon name="sym_r_favorite" size="20px" /></span>
        <span>TogetherFit</span>
      </router-link>

      <h1 v-if="route.meta.title" class="app-shell__title">{{ route.meta.title }}</h1>

      <router-link :to="{ name: 'profile' }" class="app-shell__couple" aria-label="Your profile">
        <CoupleAvatars :me="profileStore.profile" :partner="coupleStore.partner" />
      </router-link>
    </header>

    <main class="app-shell__main">
      <router-view />
    </main>

    <nav class="app-shell__tabs" aria-label="Main">
      <router-link
        v-for="tab in TABS"
        :key="tab.name"
        :to="{ name: tab.name }"
        class="app-shell__tab"
        :class="{ 'app-shell__tab--active': route.meta.tab === tab.name }"
        :aria-current="route.meta.tab === tab.name ? 'page' : undefined"
      >
        <span class="app-shell__tab-icon"><q-icon :name="tab.icon" size="24px" /></span>
        <span>{{ tab.label }}</span>
      </router-link>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useProfileStore } from '../stores/profile'
import { useCoupleStore } from '../stores/couple'
import { useLiveStore } from '../stores/live'
import { useAuthStore } from '../stores/auth'
import CoupleAvatars from '../components/shell/CoupleAvatars.vue'

const TABS = [
  { name: 'home', label: 'Home', icon: 'sym_r_home' },
  { name: 'round', label: 'Round', icon: 'sym_r_flag' },
  { name: 'history', label: 'History', icon: 'sym_r_monitoring' },
  { name: 'profile', label: 'Profile', icon: 'sym_r_person' }
] as const

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const profileStore = useProfileStore()
const coupleStore = useCoupleStore()
const liveStore = useLiveStore()

// Back = where the user came from (e.g. Achievements opened from Home);
// straight to the parent screen when there's no in-app history.
function goBack() {
  if (window.history.state?.back) router.back()
  else if (route.meta.backTo) router.push({ name: route.meta.backTo })
}

// Live updates for as long as the app shell is up (i.e. while paired).
watch(
  () => coupleStore.coupleId,
  (id) => {
    if (id) liveStore.start(id)
  },
  { immediate: true }
)

// If the couple changes (e.g. partner data, or somehow unpaired), refresh
// the header and re-check where the user belongs.
watch(
  () => liveStore.tick,
  async () => {
    if (!authStore.user) return
    const state = await coupleStore.load(authStore.user.id).catch(() => coupleStore.state)
    if (state !== 'paired') router.replace({ name: 'pairing' })
  }
)

onBeforeUnmount(() => liveStore.stop())
</script>

<style scoped lang="scss">
.app-shell {
  min-height: 100vh;
  max-width: $tf-shell-max-width;
  margin: 0 auto;
  background: $tf-bg;
  display: flex;
  flex-direction: column;

  // On a wide screen the phone-width column gets a subtle frame.
  @media (min-width: 560px) {
    box-shadow: 0 0 0 1px $tf-line, 0 20px 60px rgba(43, 35, 51, 0.08);
  }

  &__header {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
    background: rgba($tf-bg, 0.94);
    backdrop-filter: blur(8px);
  }

  &__brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-weight: 800;
    font-size: 19px;
    color: $tf-text-primary;
    text-decoration: none;
    min-height: $tf-tap-min;
  }

  &__logo {
    width: 34px;
    height: 34px;
    border-radius: 11px;
    background: $primary;
    color: #fff;
    display: grid;
    place-items: center;
  }

  &__title {
    flex: 1;
    margin: 0;
    font-size: 19px;
    font-weight: 800;
    line-height: 1.2;
  }

  &__couple {
    margin-left: auto;
    text-decoration: none;
    color: inherit;
    display: inline-flex;
    align-items: center;
    min-height: $tf-tap-min;
    border-radius: 999px;
  }

  &__main {
    flex: 1;
    padding: 4px 16px 24px;
  }

  &__tabs {
    position: sticky;
    bottom: 0;
    z-index: 10;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    background: #fff;
    border-top: 1px solid $tf-line;
    padding: 6px 8px calc(8px + env(safe-area-inset-bottom));
  }

  &__tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-height: 56px;
    color: $tf-text-secondary;
    font-size: 12px;
    font-weight: 700;
    text-decoration: none;
    border-radius: 14px;

    &--active {
      color: $tf-coral-text;

      .app-shell__tab-icon {
        background: $tf-coral-soft;
      }
    }
  }

  &__tab-icon {
    width: 56px;
    height: 30px;
    border-radius: 999px;
    display: grid;
    place-items: center;
    transition: background-color 0.15s ease;
  }
}
</style>
