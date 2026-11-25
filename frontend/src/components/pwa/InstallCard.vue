<template>
  <!-- variant="banner": dismissible card on Home (shown until dismissed).
       variant="row": permanent entry on Profile. -->
  <section
    v-if="variant === 'row' ? install.installable : install.showBanner"
    class="install-card"
    :class="`install-card--${variant}`"
    aria-labelledby="install-title"
  >
    <img src="/icons/icon-192x192.png" alt="" class="install-card__icon" width="48" height="48" />
    <div class="install-card__text">
      <h2 id="install-title" class="install-card__title">Install TogetherFit</h2>
      <p class="install-card__muted">
        {{ install.canPrompt ? 'Open it from your home screen, full-screen like an app.' : 'Add it to your Home Screen for quick check-ins.' }}
      </p>
    </div>
    <div class="install-card__actions">
      <q-btn :label="install.canPrompt ? 'Install' : 'Show me how'" no-caps color="primary" :loading="busy" @click="onInstall" />
      <q-btn
        v-if="variant === 'banner'"
        flat
        round
        dense
        icon="sym_r_close"
        color="grey-8"
        aria-label="Not now"
        class="install-card__close"
        @click="install.dismissBanner()"
      />
    </div>
    <IosInstallGuide v-model="guideOpen" />
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useQuasar } from 'quasar'
import { useInstallStore } from '../../stores/install'
import IosInstallGuide from './IosInstallGuide.vue'

withDefaults(defineProps<{ variant?: 'banner' | 'row' }>(), { variant: 'banner' })

const $q = useQuasar()
const install = useInstallStore()
const guideOpen = ref(false)
const busy = ref(false)

async function onInstall() {
  if (!install.canPrompt) {
    guideOpen.value = true
    return
  }
  busy.value = true
  try {
    const outcome = await install.promptInstall()
    if (outcome === 'accepted') $q.notify({ message: 'Installed! Find TogetherFit on your home screen.', color: 'dark', icon: 'sym_r_check_circle' })
  } finally {
    busy.value = false
  }
}
</script>

<style scoped lang="scss">
.install-card {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px 14px;
  align-items: center;
  background: #fff;
  border-radius: $tf-card-radius;
  box-shadow: $tf-card-shadow;
  padding: 14px 16px;

  &--banner {
    border: 2px dashed rgba($primary, 0.35);
    box-shadow: none;
  }

  &__icon {
    border-radius: 12px;
  }

  &__title {
    margin: 0;
    font-size: 16px;
    font-weight: 800;
  }

  &__muted {
    margin: 2px 0 0;
    font-size: 13px;
    color: $tf-text-secondary;
    line-height: 1.4;
  }

  &__actions {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 8px;

    .q-btn:first-child {
      flex: 1;
    }
  }

  &__close {
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
