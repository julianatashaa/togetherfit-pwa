<template>
  <span class="person-avatar" :class="`person-avatar--${tone}`" :style="{ width: `${size}px`, height: `${size}px` }">
    <img v-if="photoUrl && !failed" :src="photoUrl" alt="" @error="failed = true" />
    <span v-else :style="{ fontSize: `${Math.round(size * 0.42)}px` }" aria-hidden="true">{{ initial }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

// An uploaded photo wherever there is one; the first letter of the name
// otherwise (or if the photo fails to load).
const props = withDefaults(
  defineProps<{ name?: string | null; photoUrl?: string | null; size?: number; tone?: 'coral' | 'mint' }>(),
  { size: 36, tone: 'coral' }
)

const failed = ref(false)
watch(
  () => props.photoUrl,
  () => (failed.value = false)
)

const initial = computed(() => (props.name?.trim().charAt(0) || '?').toUpperCase())
</script>

<style scoped lang="scss">
.person-avatar {
  display: inline-grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  font-weight: 800;
  color: #fff;

  &--coral {
    background: $primary;
  }

  &--mint {
    background: $secondary;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}
</style>
