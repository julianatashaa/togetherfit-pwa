<template>
  <section class="penalty-panel" aria-labelledby="penalty-panel-title">
    <div class="penalty-panel__head">
      <div id="penalty-panel-title" class="text-subtitle2">Penalty</div>
      <span class="penalty-panel__edits">{{ penaltyEditsLabel(left) }}</span>
    </div>

    <!-- Partner asked for a change: I answer it -->
    <div v-if="pending && pending.requestedBy !== myId && lock !== 'window-open'" class="penalty-panel__card" role="status">
      <div class="penalty-panel__card-title">{{ partnerName }} wants to change the penalty to:</div>
      <div class="penalty-panel__card-penalty">{{ pending.newPenalty }}</div>
      <div class="penalty-panel__muted">Until you agree, the current penalty stays: {{ round.penalty }}</div>
      <div class="penalty-panel__actions">
        <q-btn label="Agree" icon="sym_r_check" color="primary" no-caps unelevated :loading="saving" @click="answer(true)" />
        <q-btn label="Decline" outline color="primary" no-caps :disable="saving" @click="answer(false)" />
      </div>
    </div>

    <!-- I asked for a change: waiting on my partner -->
    <div v-else-if="pending && lock !== 'window-open'" class="penalty-panel__card penalty-panel__card--quiet" role="status">
      <div class="penalty-panel__card-title">Waiting for {{ partnerName }} to agree to:</div>
      <div class="penalty-panel__card-penalty">{{ pending.newPenalty }}</div>
      <div class="penalty-panel__muted">Until they agree, the current penalty stays.</div>
      <q-btn
        label="Withdraw request"
        flat
        dense
        no-caps
        color="primary"
        class="q-mt-sm"
        :disable="saving"
        @click="withdrawDialog = true"
      />
    </div>

    <q-btn
      v-if="!lock"
      label="Change penalty"
      icon="sym_r_edit"
      outline
      no-caps
      color="primary"
      class="full-width q-mt-sm"
      :disable="saving"
      @click="openDialog"
    />
    <!-- Explain why instead of just hiding the button. (A pending change
         explains itself in its card above.) -->
    <p v-else-if="lock === 'window-open' || !pending" class="penalty-panel__locked">
      <q-icon name="sym_r_lock" size="16px" aria-hidden="true" />
      <span>{{ penaltyLockMessage(lock) }}</span>
    </p>

    <PenaltyHistory
      :changes="round.penaltyChanges"
      :timezone="round.timezone"
      :my-id="myId"
      :my-name="myName"
      :partner-name="partnerName"
      class="q-mt-md"
    />

    <q-dialog v-model="withdrawDialog">
      <q-card class="tf-card penalty-panel__dialog">
        <div class="text-h6">Withdraw your request?</div>
        <div class="penalty-panel__muted">
          The penalty stays as it is. The edit you used is not given back, so you'll have {{ left }} of
          {{ PENALTY_EDIT_LIMIT }} left.
        </div>
        <q-btn label="Withdraw request" color="primary" class="full-width q-mt-md" :loading="saving" @click="withdraw" />
        <q-btn flat label="Keep it" color="grey-7" class="full-width q-mt-sm" :disable="saving" @click="withdrawDialog = false" />
      </q-card>
    </q-dialog>

    <q-dialog v-model="dialog">
      <q-card class="tf-card penalty-panel__dialog">
        <div class="text-h6">Change the penalty</div>
        <div class="penalty-panel__muted">
          {{ partnerName }} has to agree before it changes. This uses 1 of the {{ left }} penalty edits left, even if
          {{ partnerName }} declines.
        </div>
        <q-form class="q-mt-md" @submit.prevent="submit">
          <q-input
            v-model="draft"
            label="New penalty"
            dense
            autofocus
            maxlength="200"
            :rules="[(v: string) => (v ?? '').trim().length > 0 || 'Required', (v: string) => v.trim() !== round.penalty || 'That is already the penalty']"
          />
          <q-btn type="submit" label="Send to partner" color="primary" class="full-width q-mt-md" :loading="saving" />
          <q-btn flat label="Cancel" color="grey-7" class="full-width q-mt-sm" :disable="saving" @click="dialog = false" />
        </q-form>
      </q-card>
    </q-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Round } from '../../services/roundService'
import {
  PENALTY_EDIT_LIMIT,
  penaltyEditsLabel,
  penaltyEditsLeft,
  penaltyLock,
  penaltyLockMessage,
  pendingPenaltyChange
} from '../../utils/penaltyEdits'
import PenaltyHistory from './PenaltyHistory.vue'

const props = defineProps<{
  round: Round
  myId: string
  myName: string
  partnerName: string
  now: Date
  saving?: boolean
}>()

const emit = defineEmits<{
  request: [penalty: string, version: number]
  respond: [agree: boolean, version: number]
  withdraw: []
}>()

const withdrawDialog = ref(false)

function withdraw() {
  emit('withdraw')
  withdrawDialog.value = false
}

const left = computed(() => penaltyEditsLeft(props.round))
const pending = computed(() => pendingPenaltyChange(props.round))
const lock = computed(() => penaltyLock(props.round, props.now))

const dialog = ref(false)
const draft = ref('')
// The round version on screen when the user opened the dialog / saw the card.
const shownVersion = ref(0)

function openDialog() {
  draft.value = props.round.penalty
  shownVersion.value = props.round.version
  dialog.value = true
}

function submit() {
  emit('request', draft.value.trim(), shownVersion.value)
  dialog.value = false
}

function answer(agree: boolean) {
  emit('respond', agree, props.round.version)
}
</script>

<style scoped lang="scss">
.penalty-panel {
  width: 100%;
  margin-top: 16px;
  text-align: left;

  &__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  &__edits {
    font-size: 12px;
    color: $tf-text-secondary;
  }

  &__card {
    margin-top: 8px;
    border: 1px solid $primary;
    border-radius: 8px;
    padding: 12px 14px;

    &--quiet {
      border-color: $tf-bg;
      background: $tf-bg;
    }
  }

  &__card-title {
    font-size: 13px;
    color: $tf-text-secondary;
  }

  &__card-penalty {
    font-weight: 600;
    color: $tf-text-primary;
    margin-top: 2px;
    word-break: break-word;
  }

  &__muted {
    font-size: 12px;
    color: $tf-text-secondary;
    margin-top: 4px;
  }

  &__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-top: 10px;
  }

  &__locked {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: 13px;
    color: $tf-text-secondary;
    margin: 8px 0 0;
  }

  &__dialog {
    width: 100%;
    max-width: 380px;
  }
}
</style>
