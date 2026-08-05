<template>
  <div class="auth-page flex flex-center column">
    <q-card flat class="tf-card auth-page__card">
      <div class="auth-page__brand">
        <img :src="APP_LOGO" alt="" class="auth-page__logo" />
        <span class="auth-page__app-name">{{ APP_NAME }}</span>
      </div>
      <div class="auth-page__subtitle">{{ subtitle }}</div>

      <slot />
    </q-card>
  </div>
</template>

<script setup lang="ts">
import { APP_NAME, APP_LOGO } from '../../branding'

defineProps<{
  subtitle: string
}>()
</script>

<style scoped lang="scss">
.auth-page {
  min-height: 100vh;
  padding: 24px;

  &__card {
    width: 100%;
    max-width: 380px;
    display: flex;
    flex-direction: column;
  }

  &__brand {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__logo {
    width: 28px;
    height: 28px;
  }

  &__app-name {
    font-size: 20px;
    font-weight: 700;
    color: $tf-text-primary;
  }

  &__subtitle {
    color: $tf-text-secondary;
    font-size: 13px;
    margin-top: 4px;
    margin-bottom: 20px;
  }
}
</style>
