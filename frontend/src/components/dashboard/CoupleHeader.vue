<template>
  <q-card flat class="tf-card couple-header">
    <div class="couple-header__brand">
      <img :src="APP_LOGO" alt="" class="couple-header__logo" />
      <span class="couple-header__app-name">{{ APP_NAME }}</span>
    </div>

    <div class="couple-header__greeting">
      <div class="text-h6 couple-header__greeting-text">{{ greeting }}, {{ greetingName }}!</div>
      <div class="couple-header__subtitle">{{ APP_TAGLINE }}</div>
    </div>

    <div class="couple-header__partners">
      <div v-for="partner in partners" :key="partner.name" class="couple-header__partner">
        <q-avatar color="primary" text-color="white" size="40px">
          {{ initials(partner.name) }}
        </q-avatar>
        <span class="couple-header__partner-name">{{ partner.name }}</span>
      </div>
    </div>
  </q-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { APP_NAME, APP_TAGLINE, APP_LOGO } from '../../branding'

interface Partner {
  name: string
}

const props = defineProps<{
  greetingName: string
  partners: Partner[]
}>()

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
})

function initials(name: string): string {
  return name.charAt(0).toUpperCase()
}
</script>

<style scoped lang="scss">
.couple-header {
  display: flex;
  flex-direction: column;
  gap: 16px;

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
    font-weight: 700;
    color: $tf-text-primary;
  }

  &__greeting-text {
    color: $tf-text-primary;
  }

  &__subtitle {
    color: $tf-text-secondary;
    font-size: 13px;
    margin-top: 2px;
  }

  &__partners {
    display: flex;
    gap: 20px;
  }

  &__partner {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__partner-name {
    font-weight: 600;
    color: $tf-text-primary;
  }
}
</style>
