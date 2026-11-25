<template>
  <div class="round-result">
    <!-- Passed: celebration -->
    <template v-if="round.status === 'passed'">
      <div class="round-result__burst" aria-hidden="true">
        <span v-for="n in 22" :key="n" class="round-result__confetti" :style="confettiStyle(n)" />
        <div class="round-result__emoji">🎉</div>
      </div>
      <h2 class="round-result__headline">You both made it!</h2>
      <div class="round-result__subtitle">
        Each of you lost at least {{ round.targetKg }} kg. No penalty this round.
      </div>
    </template>

    <!-- Failed: the penalty -->
    <template v-else>
      <q-icon name="sym_r_sentiment_dissatisfied" color="negative" size="44px" aria-hidden="true" />
      <h2 class="round-result__headline round-result__headline--fail">So close! The team didn't make it.</h2>
      <div class="round-result__penalty">
        <div class="round-result__penalty-label">You both owe the penalty:</div>
        <div class="round-result__penalty-text">{{ round.penalty }}</div>
      </div>
    </template>

    <div class="round-result__people">
      <div v-for="person in people" :key="person.userId" class="round-result__person">
        <div class="round-result__person-head">
          <PersonAvatar :name="person.rawName" :photo-url="person.photo" :size="32" :tone="person.isMe ? 'coral' : 'mint'" />
          <span class="round-result__name">{{ person.name }}</span>
          <q-badge :color="resultColor(person.result)" :label="resultLabel(person.result)" />
        </div>
        <div class="round-result__detail">
          <template v-if="person.start && person.end">
            {{ person.start.weightKg }} → {{ person.end.weightKg }} kg ·
            lost {{ lost(person.start.weightKg, person.end.weightKg) }} of {{ round.targetKg }} kg
          </template>
          <template v-else>No end-of-round check-in</template>
        </div>

        <div v-if="round.status === 'failed'" class="round-result__penalty-status">
          <template v-if="person.penaltyDoneAt">
            <q-icon name="sym_r_check_circle" color="positive" size="18px" aria-hidden="true" />
            Penalty done {{ formatRoundDate(person.penaltyDoneAt, round.timezone) }}
            <q-btn
              v-if="person.isMe"
              flat
              dense
              no-caps
              size="sm"
              label="Undo"
              color="grey-7"
              :disable="saving"
              @click="emit('penalty', false)"
            />
          </template>
          <q-btn
            v-else-if="person.isMe"
            label="Done, I did my penalty"
            icon="sym_r_check"
            color="negative"
            no-caps
            class="full-width q-mt-xs"
            :loading="saving"
            @click="emit('penalty', true)"
          />
          <span v-else class="round-result__muted">Penalty not done yet</span>
        </div>
      </div>
    </div>

    <div class="round-result__next">
      <div class="text-subtitle2">Next round</div>
      <div class="round-result__muted">
        Same again: {{ periodLabel(round.period) }}, lose {{ round.targetKg }} kg, penalty "{{ round.penalty }}".
        {{ partnerName }} will need to agree.
      </div>
      <q-btn label="Propose the same again" color="primary" class="full-width q-mt-sm" :loading="saving" @click="emit('same')" />
      <q-btn flat label="Change settings first" color="primary" class="full-width q-mt-xs" :disable="saving" @click="emit('customize')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { findWeighIn, periodLabel, type PartnerResult, type Round } from '../../services/roundService'
import { formatRoundDate } from '../../utils/time'
import PersonAvatar from '../shell/PersonAvatar.vue'

const props = defineProps<{
  round: Round
  myId: string
  myName: string
  partnerName: string
  myPhoto?: string | null
  partnerPhoto?: string | null
  saving?: boolean
}>()

const emit = defineEmits<{
  penalty: [done: boolean]
  same: []
  customize: []
}>()

// Me first, then my partner.
const people = computed(() =>
  [
    ...props.round.partners.filter((p) => p.userId === props.myId),
    ...props.round.partners.filter((p) => p.userId !== props.myId)
  ].map((p) => ({
      userId: p.userId,
      isMe: p.userId === props.myId,
      name: p.userId === props.myId ? `${props.myName} (you)` : props.partnerName,
      rawName: p.userId === props.myId ? props.myName : props.partnerName,
      photo: p.userId === props.myId ? props.myPhoto : props.partnerPhoto,
      result: p.result,
      penaltyDoneAt: p.penaltyDoneAt,
      start: findWeighIn(props.round, p.userId, 'start'),
      end: findWeighIn(props.round, p.userId, 'end')
    }))
)

function lost(start: number, end: number): string {
  return `${+(start - end).toFixed(2)} kg`
}

function resultLabel(result: PartnerResult | null): string {
  if (result === 'passed') return 'Passed'
  if (result === 'missed') return 'Missed check-in'
  return 'Failed'
}

function resultColor(result: PartnerResult | null): string {
  return result === 'passed' ? 'positive' : 'negative'
}

const CONFETTI_COLORS = ['#2563EB', '#10B981', '#F59E0B', '#E11D48']

// Fixed (not random) offsets so the burst looks the same on every render.
function confettiStyle(n: number) {
  const angle = (n / 22) * 2 * Math.PI
  const reach = n % 2 ? 120 : 80
  return {
    '--dx': `${Math.round(Math.cos(angle) * reach)}px`,
    '--dy': `${Math.round(Math.sin(angle) * reach * 0.75 - 20)}px`,
    background: CONFETTI_COLORS[n % CONFETTI_COLORS.length],
    animationDelay: `${(n % 5) * 40}ms`
  }
}
</script>

<style scoped lang="scss">
.round-result {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;

  &__burst {
    position: relative;
    width: 100%;
    height: 120px;
    overflow: hidden; // confetti stays inside its own area
    display: flex;
    align-items: center;
    justify-content: center;
  }

  &__emoji {
    font-size: 64px;
    animation: tf-pop 600ms ease-out both;
  }

  &__confetti {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 8px;
    height: 8px;
    border-radius: 2px;
    opacity: 0;
    animation: tf-confetti 1100ms ease-out forwards;
  }

  &__headline {
    margin: 4px 0 0;
    font-size: 28px;
    font-weight: 800;
    line-height: 1.15;
    color: $tf-text-primary;

    &--fail {
      font-size: 22px;
    }
  }

  &__subtitle,
  &__muted {
    color: $tf-text-secondary;
    font-size: 13px;
    margin-top: 4px;
  }

  &__penalty {
    width: 100%;
    margin-top: 12px;
    padding: 14px 16px;
    border-radius: 8px;
    background: rgba($negative, 0.08);
    border: 1px solid rgba($negative, 0.25);
  }

  &__penalty-label {
    font-size: 13px;
    color: $negative;
    font-weight: 600;
  }

  &__penalty-text {
    font-size: 18px;
    font-weight: 700;
    color: $tf-text-primary;
    word-break: break-word;
  }

  &__people {
    width: 100%;
    margin-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    text-align: left;
  }

  &__person {
    background: $tf-bg;
    border-radius: 8px;
    padding: 12px 14px;
  }

  &__person-head {
    display: flex;
    align-items: center;
    gap: 10px;

    .round-result__name {
      flex: 1;
    }
  }

  &__name {
    font-weight: 600;
    color: $tf-text-primary;
  }

  &__detail {
    font-size: 13px;
    color: $tf-text-primary;
    margin-top: 2px;
  }

  &__penalty-status {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    font-size: 13px;
    margin-top: 8px;
  }

  &__next {
    width: 100%;
    margin-top: 20px;
    text-align: left;
  }
}

@keyframes tf-pop {
  0% {
    transform: scale(0.3);
    opacity: 0;
  }
  70% {
    transform: scale(1.15);
    opacity: 1;
  }
  100% {
    transform: scale(1);
  }
}

@keyframes tf-confetti {
  0% {
    transform: translate(-50%, -50%) scale(0.6);
    opacity: 1;
  }
  100% {
    transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) rotate(200deg);
    opacity: 0;
  }
}

// Reduced motion: no burst animation -- the confetti sits still, already
// spread out, so the moment is still celebratory.
@media (prefers-reduced-motion: reduce) {
  .round-result__emoji {
    animation: none;
  }

  .round-result__confetti {
    animation: none;
    opacity: 0.9;
    transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy)));
  }
}
</style>
