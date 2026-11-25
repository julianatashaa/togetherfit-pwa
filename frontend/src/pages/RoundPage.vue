<template>
  <div class="round-page flex flex-center column">
    <q-card flat class="tf-card round-page__card">
      <div v-if="loading" class="round-page__status">
        <q-spinner color="primary" size="32px" />
      </div>

      <template v-else-if="error">
        <q-icon name="error_outline" color="negative" size="32px" />
        <div class="text-negative q-mt-sm">{{ error }}</div>
        <q-btn flat label="Retry" color="primary" class="q-mt-md" @click="load" />
      </template>

      <template v-else-if="view === 'unpaired'">
        <div class="text-h6">Pair up first</div>
        <div class="round-page__subtitle">Rounds are set up together, so you need a partner first.</div>
        <q-btn label="Pair with a partner" color="primary" class="full-width q-mt-md" @click="router.push({ name: 'pairing' })" />
      </template>

      <!-- The round that just finished: celebration or denda -->
      <template v-else-if="view === 'result' && finishedRound">
        <RoundResult
          :round="finishedRound"
          :my-id="myId"
          :my-name="myName"
          :partner-name="partnerName"
          :saving="saving"
          @denda="markDendaDone"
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
        <q-icon name="hourglass_top" color="primary" size="32px" />
        <div class="text-h6 q-mt-sm">Waiting for {{ partnerName }}</div>
        <div class="round-page__subtitle">The round starts as soon as they tap Setuju.</div>
        <RoundTerms :settings="openRound" class="q-mt-md" />
        <q-btn flat label="Edit proposal" color="primary" class="full-width q-mt-md" @click="startEditing" />
      </template>

      <!-- Partner proposed it; my turn to agree or counter -->
      <template v-else-if="view === 'review' && openRound">
        <q-icon name="handshake" color="primary" size="32px" />
        <div class="text-h6 q-mt-sm">{{ partnerName }} proposed a round</div>
        <div class="round-page__subtitle">Agree to start it now, or suggest different terms.</div>
        <RoundTerms :settings="openRound" class="q-mt-md" />
        <q-btn label="Setuju" icon="check" color="primary" class="full-width q-mt-md" :loading="saving" @click="agreeDialog = true" />
        <q-btn flat label="Suggest changes" color="primary" class="full-width q-mt-sm" :disable="saving" @click="startEditing" />
      </template>

      <!-- Running -->
      <template v-else-if="view === 'active' && activeRound">
        <q-icon name="flag" color="secondary" size="32px" />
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
          <WeightForm
            label="Weight right now (kg)"
            submit-label="Save start weight"
            :initial-kg="myStart?.weightKg ?? myLatestWeighIn?.weightKg"
            :saving="saving"
            class="q-mt-sm"
            @submit="handleStartWeight"
          >
            <q-btn v-if="myStart" flat label="Cancel" color="grey-7" class="full-width q-mt-sm" @click="showStartForm = false" />
          </WeightForm>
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
          icon="monitor_weight"
          color="primary"
          class="full-width q-mt-md"
          @click="router.push({ name: 'check-in' })"
        />
      </template>

      <div v-if="actionError" class="text-negative q-mt-md">{{ actionError }}</div>

      <!-- Setuju: also captures the start weight (optional -- can be done later) -->
      <q-dialog v-model="agreeDialog">
        <q-card class="tf-card round-page__dialog">
          <div class="text-h6">Setuju — start the round</div>
          <div class="round-page__subtitle">
            Weigh yourself now: this is your start weight. By the end you need to have lost
            {{ openRound?.targetKg }} kg from it.
          </div>
          <WeightForm
            label="Weight right now (kg)"
            submit-label="Setuju & start"
            :initial-kg="myLatestWeighIn?.weightKg"
            :saving="saving"
            class="q-mt-md"
            @submit="handleAgree"
          >
            <q-btn flat no-caps label="Setuju — I'll weigh in later" color="primary" class="full-width q-mt-sm" :disable="saving" @click="handleAgree(null)" />
          </WeightForm>
        </q-card>
      </q-dialog>

      <q-btn
        v-if="!loading"
        flat
        dense
        size="sm"
        label="Back to dashboard"
        color="grey-7"
        class="q-mt-lg"
        @click="router.push('/dashboard')"
      />
    </q-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useRound } from '../composables/useRound'
import { useProfileStore } from '../stores/profile'
import { canChangeStartWeight, type RoundSettings } from '../services/roundService'
import { formatRoundDate, formatRoundTime } from '../utils/time'
import RoundSettingsForm from '../components/round/RoundSettingsForm.vue'
import RoundTerms from '../components/round/RoundTerms.vue'
import RoundProgress from '../components/round/RoundProgress.vue'
import RoundResult from '../components/round/RoundResult.vue'
import WeightForm from '../components/round/WeightForm.vue'

const POLL_MS = 5000

const router = useRouter()
const profileStore = useProfileStore()
const editing = ref(false)
const agreeDialog = ref(false)
const showStartForm = ref(false)
const now = ref(new Date())
let clockTimer: ReturnType<typeof setInterval> | undefined
const formKey = ref(0)
let pollTimer: ReturnType<typeof setInterval> | undefined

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
  markDendaDone,
  proposeSameAgain,
  startNextRoundSetup,
  cancelNextRoundSetup
} = useRound()

function cancelForm() {
  if (editing.value) editing.value = false
  else cancelNextRoundSetup()
}

const partnerName = computed(() => partner.value?.name || 'your partner')
const myName = computed(() => profileStore.profile?.name || 'You')
const windowOpen = computed(
  () =>
    !!activeRound.value?.checkinOpensAt && now.value.getTime() >= new Date(activeRound.value.checkinOpensAt).getTime()
)

async function handleAgree(weightKg: number | null) {
  const ok = await agree(weightKg)
  if (ok) agreeDialog.value = false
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

onMounted(() => {
  load()
  // Only poll while there's something to wait for, and not mid-edit.
  // Keep the partner's side current (agreement, edits, start weight,
  // check-in) -- but never while one of my own forms or dialogs is open.
  pollTimer = setInterval(() => {
    const myStartFormShowing = view.value === 'active' && (!myStart.value || showStartForm.value)
    if (!editing.value && !agreeDialog.value && !myStartFormShowing) refresh()
  }, POLL_MS)
  clockTimer = setInterval(() => (now.value = new Date()), 30000)
})

onBeforeUnmount(() => {
  clearInterval(pollTimer)
  clearInterval(clockTimer)
})
</script>

<style scoped lang="scss">
.round-page {
  min-height: 100vh;
  padding: 24px;

  &__card {
    width: 100%;
    max-width: 420px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  &__status {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 24px 0;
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
