<template>
  <div class="couple-avatars" role="img" :aria-label="label">
    <PersonAvatar :name="me?.name" :photo-url="me?.avatarUrl" :size="size" tone="coral" class="couple-avatars__one" />
    <span class="couple-avatars__heart" aria-hidden="true">
      <q-icon name="sym_r_favorite" size="12px" />
    </span>
    <PersonAvatar :name="partner?.name" :photo-url="partner?.avatarUrl" :size="size" tone="mint" class="couple-avatars__two" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { UserProfile } from '@shared/types/user'
import PersonAvatar from './PersonAvatar.vue'

const props = withDefaults(defineProps<{ me: UserProfile | null; partner: UserProfile | null; size?: number }>(), {
  size: 36
})

const label = computed(() => `${props.me?.name || 'You'} and ${props.partner?.name || 'your partner'}`)
</script>

<style scoped lang="scss">
.couple-avatars {
  display: inline-flex;
  align-items: center;

  &__heart {
    z-index: 2;
    margin: 0 -7px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #fff;
    color: $tf-coral;
    display: grid;
    place-items: center;
    box-shadow: $tf-card-shadow;
  }

  &__one,
  &__two {
    border: 3px solid $tf-bg;
  }
}
</style>
