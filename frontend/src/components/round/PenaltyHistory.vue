<template>
  <div v-if="changes.length" class="penalty-history">
    <div class="penalty-history__title">{{ title }}</div>
    <ol class="penalty-history__list">
      <li v-for="c in changes" :key="c.id" class="penalty-history__item">
        <div class="penalty-history__change">
          <!-- Struck through only when the change actually took effect. -->
          <span class="penalty-history__old" :class="{ 'penalty-history__old--replaced': c.status === 'applied' || c.status === 'agreed' }">
            {{ c.oldPenalty }}
          </span>
          <q-icon name="sym_r_arrow_forward" size="14px" aria-label="changed to" />
          <span class="penalty-history__new">{{ c.newPenalty }}</span>
        </div>
        <div class="penalty-history__meta">
          {{ nameOf(c.requestedBy) }} · {{ formatRoundTime(c.createdAt, timezone) }} · {{ outcome(c) }}
        </div>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import type { PenaltyChange } from '../../services/roundService'
import { formatRoundTime } from '../../utils/time'

const props = withDefaults(
  defineProps<{
    changes: PenaltyChange[]
    timezone: string
    myId: string
    myName: string
    partnerName: string
    title?: string
  }>(),
  { title: 'Penalty changes' }
)

function nameOf(userId: string | null) {
  if (!userId) return ''
  return userId === props.myId ? props.myName : props.partnerName
}

function outcome(c: PenaltyChange) {
  switch (c.status) {
    case 'applied':
      return 'changed before the round started'
    case 'pending':
      return 'waiting for an answer'
    case 'agreed':
      return `agreed by ${nameOf(c.respondedBy)}`
    case 'declined':
      return `declined by ${nameOf(c.respondedBy)}`
    case 'expired':
      return 'expired when check-in opened'
    case 'withdrawn':
      return 'withdrawn'
  }
}
</script>

<style scoped lang="scss">
.penalty-history {
  width: 100%;
  text-align: left;

  &__title {
    font-size: 12px;
    color: $tf-text-secondary;
    margin-bottom: 6px;
  }

  &__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__item {
    border-left: 2px solid $tf-bg;
    padding-left: 10px;
  }

  &__change {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    font-size: 13px;
    word-break: break-word;
  }

  &__old {
    color: $tf-text-secondary;

    &--replaced {
      text-decoration: line-through;
    }
  }

  &__new {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__meta {
    font-size: 12px;
    color: $tf-text-secondary;
    margin-top: 2px;
  }
}
</style>
