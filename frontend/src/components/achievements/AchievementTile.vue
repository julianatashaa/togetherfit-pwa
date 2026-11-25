<template>
  <article class="achievement" :class="{ 'achievement--locked': !achievement.achieved }">
    <span class="achievement__icon" aria-hidden="true">
      <q-icon :name="achievement.achieved ? achievement.icon : 'sym_r_lock'" size="28px" />
    </span>
    <h3 class="achievement__name">{{ achievement.name }}</h3>
    <p v-if="!compact && achievement.description" class="achievement__desc">{{ achievement.description }}</p>
    <p class="achievement__status">
      <template v-if="achievement.achieved && achievement.unlockedAt">Unlocked {{ formatRoundDate(achievement.unlockedAt, timezone) }}</template>
      <template v-else-if="achievement.achieved">Unlocked</template>
      <template v-else>Locked</template>
    </p>
  </article>
</template>

<script setup lang="ts">
import type { AchievementStatus } from '../../services/achievementService'
import { formatRoundDate } from '../../utils/time'

defineProps<{ achievement: AchievementStatus; timezone: string; compact?: boolean }>()
</script>

<style scoped lang="scss">
.achievement {
  background: $tf-sunny-soft;
  border-radius: 18px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 100%;

  &__icon {
    width: 48px;
    height: 48px;
    border-radius: 16px;
    background: $accent;
    color: $tf-text-primary;
    display: grid;
    place-items: center;
    margin-bottom: 4px;
  }

  &__name {
    margin: 0;
    font-size: 15px;
    font-weight: 800;
    line-height: 1.25;
  }

  &__desc {
    margin: 0;
    font-size: 13px;
    color: $tf-text-primary;
    line-height: 1.4;
  }

  &__status {
    margin: auto 0 0;
    padding-top: 4px;
    font-size: 12px;
    font-weight: 800;
    color: $tf-sunny-text;
  }

  &--locked {
    background: #f6efea;

    .achievement__icon {
      background: #ebe1da;
      color: $tf-text-secondary;
    }

    .achievement__status {
      color: $tf-text-secondary;
    }
  }
}
</style>
