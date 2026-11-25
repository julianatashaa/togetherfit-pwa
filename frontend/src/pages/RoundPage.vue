<template>
  <div class="round-page">
    <q-card flat class="tf-card round-page__card">
      <!-- Outside the v-if chain below on purpose: it shows alongside a view. -->
      <RoundSteps
        v-if="!loading && !error && trackedRound && view !== 'setup' && !editing"
        :round="trackedRound"
        :now="now"
        class="round-page__steps"
      />

      <div v-if="loading" class="round-page__skeleton" role="status" aria-label="Loading the round">
        <q-skeleton type="circle" size="32px" />
        <q-skeleton type="text" width="70%" height="30px" />
        <q-skeleton height="120px" class="full-width" />
        <q-skeleton type="QBtn" class="full-width" height="52px" />
      </div>

      <template v-else-if="error">
        <q-icon name="sym_r_cloud_off" color="negative" size="36px" aria-hidden="true" />
        <p class="q-mt-sm q-mb-none" role="alert">{{ error }}</p>
        <q-btn label="Try again" icon="sym_r_refresh" no-caps color="primary" class="q-mt-md" @click="load" />
      </template>

      <template v-else-if="view === 'unpaired'">
        <div class="text-h6">Pair up first</div>
        <div class="round-page__subtitle">Rounds are set up together, so you need a partner first.</div>
        <q-btn label="Pair with a partner" color="primary" class="full-width q-mt-md" @click="router.push({ name: 'pairing' })" />
      </template>

      <!-- The round that just finished: celebration or penalty -->
      <template v-else-if="view === 'result' && finishedRound">
        <RoundResult
          :round="finishedRound"
          :my-id="myId"
          :my-name="myName"
          :partner-name="partnerName"
          :my-photo="profileStore.profile?.avatarUrl"
          :partner-photo="partner?.avatarUrl"
          :saving="saving"
          @penalty="markPenaltyDone"
          @same="proposeSameAgain"
          @customize="startNextRoundSetup"
        />
      </template>

      <!-- Writing a new proposal, or changing the current one -->
      <template v-else-if="view === 'setup' || editing">
        <div class="text-h6">{{ editing ? (view === 'review' ? 'Suggest changes' : 'Edit your proposal') : 'Set up the next round' }}</div>
        <div class="round-page__subtitle">
          {{
            editing && view === 'review'
              ? `${partnerName} will need to agree to your version.`
              : `Pick the round together — ${partnerName} has to agree before it starts.`
          }}
        </div>
        <RoundSettingsForm
          :key="formKey"
          :initial="editing && openRound ? openRound : prefill"
          :submit-label="editing ? 'Send changes' : 'Propose round'"
          :saving="saving"
          :cancellable="editing || settingUpNext"
          class="q-mt-md"
          @submit="handleSubmit"
          @cancel="cancelForm"
        />
      </template>

      <!-- I proposed it; waiting on my partner -->
      <template v-else-if="view === 'waiting' && openRound">
        <q-icon name="sym_r_hourglass_top" color="primary" size="36px" aria-hidden="true" />
        <div class="text-h6 q-mt-sm">Waiting for {{ partnerName }}</div>
        <div class="round-page__subtitle">The round starts as soon as they tap Agree.</div>
        <RoundTerms :settings="openRound" class="q-mt-md" />
        <q-btn label="Edit proposal" icon="sym_r_edit" outline no-caps color="primary" class="full-width q-mt-md" @click="startEditing" />
      </template>

      <!-- Partner proposed it; my turn to agree or counter -->
      <template v-else-if="view === 'review' && openRound">
        <q-icon name="sym_r_handshake" color="primary" size="36px" aria-hidden="true" />
        <div class="text-h6 q-mt-sm">{{ partnerName }} proposed a round</div>
        <div class="round-page__subtitle">Agree to start it now, or suggest different terms.</div>
        <RoundTerms :settings="openRound" class="q-mt-md" />
        <q-btn label="Agree" icon="sym_r_check" color="primary" class="full-width q-mt-md" :loading="saving" @click="openAgreeDialog" />
        <q-btn flat label="Suggest changes" color="primary" class="full-width q-mt-sm" :disable="saving" @click="startEditing" />
      </template>

      <!-- Running -->
      <template v-else-if="view === 'active' && activeRound">
        <q-icon name="sym_r_flag" color="secondary" size="36px" aria-hidden="true" />
        <div class="text-h6 q-mt-sm">Round in progress</div>
        <div class="round-page__subtitle">Started {{ formatRoundTime(activeRound.startsAt!, activeRound.timezone) }}</div>

        <RoundTerms :settings="activeRound" class="q-mt-md" />
        <RoundProgress
          :round="activeRound"
          :my-name="myName"
          :partner-name="partnerName"
          :my-start="myStart"
          :my-end="myEnd"
          :partner-start="partnerStart"
          :partner-end="partnerEnd"
          :now="now"
          class="q-mt-sm"
        />

        <!-- My start weight: missing, or still correctable in the first 24h -->
        <div v-if="!myStart || showStartForm" class="round-page__section">
          <div class="text-subtitle2">{{ myStart ? 'Change your start weight' : 'Record your start weight' }}</div>
          <div class="round-page__subtitle">
            <template v-if="myStart">You can change it during the first 24 hours of the round.</template>
            <template v-else-if="myFallback">
              If you skip this, your weigh-in of {{ myFallback.weightKg }} kg from
              {{ formatRoundDate(myFallback.weighedAt, activeRound.timezone) }} is used.
            </template>
            <template v-else>You'll need it before your end-of-round check-in.</template>
          </div>
          <BigWeightInput
            label="Your weight right now"
            submit-label="Save start weight"
            :initial-kg="myStart?.weightKg ?? myLatestWeighIn?.weightKg"
            :saving="saving"
            class="q-mt-sm"
            @submit="handleStartWeight"
          >
            <q-btn v-if="myStart" flat no-caps label="Cancel" color="grey-8" class="full-width" @click="showStartForm = false" />
          </BigWeightInput>
        </div>
        <q-btn
          v-else-if="!myEnd && canChangeStartWeight(activeRound, now)"
          flat
          dense
          no-caps
          label="Change my start weight"
          color="primary"
          class="q-mt-sm"
          @click="showStartForm = true"
        />

        <q-btn
          v-if="windowOpen"
          :label="myEnd ? 'Update my check-in' : 'Check in now'"
          icon="sym_r_monitor_weight"
          color="primary"
          class="full-width q-mt-md"
          @click="router.push({ name: 'check-in' })"
        />
      </template>

      <div v-if="actionError" class="text-negative q-mt-md">{{ actionError }}</div>

      <!-- Agree: also captures the start weight (optional -- can be done later) -->
      <q-dialog v-model="agreeDialog">
        <q-card class="tf-card round-page__dialog">
          <div class="text-h6">Agree and start the round</div>
          <div class="round-page__subtitle">
            Weigh yourself now: this is your start weight. By the end you need to have lost
            {{ openRound?.targetKg }} kg from it.
          </div>
          <BigWeightInput
            label="Your weight right now"
            submit-label="Agree & start"
            :initial-kg="myLatestWeighIn?.weightKg"
            :saving="saving"
            class="q-mt-md"
            @submit="handleAgree"
          >
            <q-btn flat no-caps label="Agree, I'll weigh in later" color="primary" class="full-width" :disable="saving" @click="handleAgree(null)" />
          </BigWeightInput>
        </q-card>
      </q-dialog>

    </q-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useRound } from '../composables/useRound'
import { useProfileStore } from '../stores/profile'
import { useLiveStore } from '../stores/live'
import { canChangeStartWeight, type RoundSettings } from '../services/roundService'
import { formatRoundDate, formatRoundTime } from '../utils/time'
import RoundSettingsForm from '../components/round/RoundSettingsForm.vue'
import RoundTerms from '../components/round/RoundTerms.vue'
import RoundProgress from '../components/round/RoundProgress.vue'
import RoundResult from '../components/round/RoundResult.vue'
import BigWeightInput from '../components/round/BigWeightInput.vue'
import RoundSteps from '../components/round/RoundSteps.vue'
import { markResultSeen } from '../utils/device'


const router = useRouter()
const profileStore = useProfileStore()
const liveStore = useLiveStore()
const editing = ref(false)
const agreeDialog = ref(false)
const showStartForm = ref(false)
const now = ref(new Date())
let clockTimer: ReturnType<typeof setInterval> | undefined
const formKey = ref(0)

const {
  loading,
  error,
  actionError,
  saving,
  partner,
  myId,
  openRound,
  activeRound,
  finishedRound,
  settingUpNext,
  view,
  prefill,
  myLatestWeighIn,
  myStart,
  myEnd,
  partnerStart,
  partnerEnd,
  myFallback,
  load,
  refresh,
  propose,
  saveChanges,
  agree,
  saveStartWeight,
  markPenaltyDone,
  proposeSameAgain,
  startNextRoundSetup,
  cancelNextRoundSetup
} = useRound()

function cancelForm() {
  if (editing.value) editing.value = false
  else cancelNextRoundSetup()
}

const partnerName = computed(() => partner.value?.name || 'your partner')
// The round the step tracker follows: the open one, else the one that just finished.
const trackedRound = computed(() => openRound.value ?? (view.value === 'result' ? finishedRound.value : null))

// Showing a finished round's result counts as "seen" on this device, so
// Home stops sending the user here for it.
watch(
  () => (view.value === 'result' ? finishedRound.value?.id : null),
  (id) => {
    if (id) markResultSeen(id)
  },
  { immediate: true }
)
const myName = computed(() => profileStore.profile?.name || 'You')
const windowOpen = computed(
  () =>
    !!activeRound.value?.checkinOpensAt && now.value.getTime() >= new Date(activeRound.value.checkinOpensAt).getTime()
)

// Remember exactly which version of the terms the user is agreeing to.
const reviewedVersion = ref<number | null>(null)

function openAgreeDialog() {
  reviewedVersion.value = openRound.value?.version ?? null
  agreeDialog.value = true
}

async function handleAgree(weightKg: number | null) {
  if (reviewedVersion.value === null) return
  await agree(weightKg, reviewedVersion.value)
  // Close either way: on success the round has started; on failure (e.g.
  // "your partner just changed the proposal") the page shows the new terms
  // and the message, and the user can review and agree again.
  agreeDialog.value = false
}

async function handleStartWeight(weightKg: number) {
  if (await saveStartWeight(weightKg)) showStartForm.value = false
}

function startEditing() {
  actionError.value = ''
  formKey.value++
  editing.value = true
}

async function handleSubmit(settings: RoundSettings) {
  const ok = editing.value && openRound.value ? await saveChanges(settings) : await propose(settings)
  if (ok) editing.value = false
}

// If the round moved on underneath an open edit form (partner agreed or
// started a different state), drop the form rather than submit stale edits.
watch(view, (next, prev) => {
  if (editing.value && next !== prev) editing.value = false
})

// The partner's side arrives live (stores/live.ts): agreement, edits, start
// weight, check-in, round closing. Forms keep what the user has typed.
watch(
  () => liveStore.tick,
  () => refresh()
)

// Close the running round the moment it ends.
watch(
  () => activeRound.value?.endsAt ?? null,
  (endsAt) => liveStore.closeRoundAt(endsAt),
  { immediate: true }
)

onMounted(() => {
  load()
  clockTimer = setInterval(() => (now.value = new Date()), 30000)
})

onBeforeUnmount(() => clearInterval(clockTimer))
</script>

<style scoped lang="scss">
.round-page {
  padding-top: 4px;

  &__card {
    width: 100%;
    max-width: 420px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  &__skeleton {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    padding: 8px 0;
  }

  &__steps {
    margin-bottom: 18px;
  }

  &__subtitle {
    color: $tf-text-secondary;
    font-size: 13px;
    margin-top: 4px;
  }

  &__section {
    width: 100%;
    margin-top: 16px;
    text-align: left;
  }

  &__dialog {
    width: 100%;
    max-width: 380px;
  }
}
</style>
