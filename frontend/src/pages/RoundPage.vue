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
          :cancellable="editing"
          class="q-mt-md"
          @submit="handleSubmit"
          @cancel="editing = false"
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
        <q-btn label="Setuju" icon="check" color="primary" class="full-width q-mt-md" :loading="saving" @click="agree" />
        <q-btn flat label="Suggest changes" color="primary" class="full-width q-mt-sm" :disable="saving" @click="startEditing" />
      </template>

      <!-- Running -->
      <template v-else-if="view === 'active' && openRound">
        <q-icon name="flag" color="secondary" size="32px" />
        <div class="text-h6 q-mt-sm">Round in progress</div>
        <div v-if="openRound.endsAt" class="round-page__subtitle">
          Started {{ formatDateTime(openRound.startsAt!) }} · ends {{ formatDateTime(openRound.endsAt) }}
        </div>
        <RoundTerms :settings="openRound" class="q-mt-md" />
      </template>

      <div v-if="actionError" class="text-negative q-mt-md">{{ actionError }}</div>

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
import type { RoundSettings } from '../services/roundService'
import RoundSettingsForm from '../components/round/RoundSettingsForm.vue'
import RoundTerms from '../components/round/RoundTerms.vue'

const POLL_MS = 5000

const router = useRouter()
const editing = ref(false)
const formKey = ref(0)
let pollTimer: ReturnType<typeof setInterval> | undefined

const { loading, error, actionError, saving, partner, openRound, view, prefill, load, refresh, propose, saveChanges, agree } =
  useRound()

const partnerName = computed(() => partner.value?.name || 'your partner')

function startEditing() {
  actionError.value = ''
  formKey.value++
  editing.value = true
}

async function handleSubmit(settings: RoundSettings) {
  const ok = editing.value && openRound.value ? await saveChanges(settings) : await propose(settings)
  if (ok) editing.value = false
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit'
  })
}

// If the round moved on underneath an open edit form (partner agreed or
// started a different state), drop the form rather than submit stale edits.
watch(view, (next, prev) => {
  if (editing.value && next !== prev) editing.value = false
})

onMounted(() => {
  load()
  // Only poll while there's something to wait for, and not mid-edit.
  pollTimer = setInterval(() => {
    if (!editing.value && (view.value === 'waiting' || view.value === 'review' || view.value === 'setup')) refresh()
  }, POLL_MS)
})

onBeforeUnmount(() => clearInterval(pollTimer))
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
}
</style>
