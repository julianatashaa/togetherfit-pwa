<template>
  <div class="pairing-page flex flex-center column">
    <div class="pairing-page__brand">
      <img :src="APP_LOGO" alt="" class="pairing-page__logo" />
      <span>TogetherFit</span>
    </div>
    <q-card flat class="tf-card pairing-page__card">
      <div v-if="loading" class="pairing-page__status">
        <q-spinner color="primary" size="32px" />
      </div>

      <template v-else-if="status === 'waiting'">
        <div class="text-h6">Waiting for your partner</div>
        <div class="pairing-page__subtitle">
          Send them the invite link, or read out the code. This page moves on by itself once they join.
        </div>

        <template v-if="invite">
          <div class="pairing-page__code">{{ formatInviteCode(invite.code) }}</div>
          <div class="pairing-page__expiry">Expires {{ formatExpiry(invite.expiresAt) }}</div>

          <q-btn
            :label="copied === 'link' ? 'Link copied!' : 'Share invite link'"
            icon="sym_r_share"
            color="primary"
            class="full-width q-mt-md"
            @click="shareLink"
          />
          <q-btn
            flat
            :label="copied === 'code' ? 'Code copied!' : 'Copy code'"
            color="primary"
            class="full-width q-mt-sm"
            @click="copy('code')"
          />
        </template>
        <div v-else class="pairing-page__subtitle q-mt-md">Your last code has expired.</div>

        <q-btn
          flat
          :label="invite ? 'Generate a new code' : 'Generate a code'"
          color="primary"
          class="full-width q-mt-sm"
          :loading="creating"
          @click="generateInvite"
        />

        <div v-if="error" class="text-negative q-mt-md">{{ error }}</div>

        <div class="pairing-page__divider">Did your partner send you a code instead?</div>
        <q-form @submit.prevent="handleJoin" class="q-gutter-md">
          <q-input v-model="joinCode" label="Partner's invite code" placeholder="ABCD-EFGH" dense :rules="[requiredRule]" />
          <q-btn type="submit" label="Join partner" color="secondary" class="full-width" :loading="joining" />
        </q-form>
        <div v-if="joinError" class="text-negative q-mt-md">{{ joinError }}</div>
      </template>

      <template v-else-if="error">
        <q-icon aria-hidden="true" name="sym_r_error" color="negative" size="32px" />
        <div class="text-negative q-mt-sm">{{ error }}</div>
        <q-btn label="Try again" color="primary" class="q-mt-md" @click="load" />
      </template>

      <template v-else>
        <div class="text-h6">Pair with your partner</div>
        <div class="pairing-page__subtitle">Create an invite to send them, or enter a code they sent you.</div>

        <q-btn
          label="Create invite"
          color="primary"
          class="full-width q-mt-md"
          :loading="creating"
          @click="generateInvite"
        />

        <div class="pairing-page__divider">or</div>

        <q-form @submit.prevent="handleJoin" class="q-gutter-md">
          <q-input v-model="joinCode" label="Invite code" placeholder="ABCD-EFGH" dense :rules="[requiredRule]" />
          <q-btn type="submit" label="Join" color="secondary" class="full-width" :loading="joining" />
        </q-form>

        <div v-if="joinError" class="text-negative q-mt-md">{{ joinError }}</div>
      </template>

      <q-btn
        v-if="!loading"
        flat
        dense
        no-caps
        icon="sym_r_logout"
        label="Log out"
        color="grey-8"
        class="q-mt-lg"
        @click="signOut"
      />
    </q-card>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { usePairing } from '../composables/usePairing'
import { shareOrCopy } from '../utils/device'
import { APP_LOGO } from '../branding'
import { useAuth } from '../composables/useAuth'
import { useLiveStore } from '../stores/live'
import { requiredRule } from '../utils/validationRules'
import { formatInviteCode, inviteLink } from '../utils/inviteCode'

const props = defineProps<{ code?: string }>()


const router = useRouter()
const { signOut } = useAuth()
const liveStore = useLiveStore()
const joinCode = ref('')
const copied = ref<'link' | 'code' | null>(null)

const {
  loading,
  error,
  status,
  invite,
  creating,
  joining,
  joinError,
  load,
  checkIfPartnerJoined,
  coupleId,
  generateInvite,
  joinWithCode
} = usePairing()

function formatExpiry(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}

// Phone: the share sheet (WhatsApp, Messages...). Desktop: copies the link.
async function shareLink() {
  if (!invite.value) return
  const text = `Join me on TogetherFit! Tap to pair up: ${inviteLink(invite.value.code)} (or enter code ${formatInviteCode(invite.value.code)})`
  const result = await shareOrCopy(text, 'Join me on TogetherFit')
  if (result === 'copied') {
    copied.value = 'link'
    setTimeout(() => (copied.value = null), 1500)
  }
}

async function copy(what: 'link' | 'code') {
  if (!invite.value) {
    return
  }

  const text = what === 'link' ? inviteLink(invite.value.code) : formatInviteCode(invite.value.code)

  try {
    await navigator.clipboard.writeText(text)
    copied.value = what
    setTimeout(() => {
      copied.value = null
    }, 1500)
  } catch {
    // Clipboard API unavailable or denied -- the code is already on screen to copy by hand.
  }
}

async function handleJoin() {
  await joinWithCode(joinCode.value)
}

// A code arrives via the /join/:code deep link -- pre-fill it, but never
// auto-submit: chat apps commonly fetch link URLs to build a preview, which
// would silently burn a single-use invite before the real person clicks.
watch(
  () => [status.value, props.code] as const,
  ([currentStatus, code]) => {
    if (currentStatus !== 'paired' && code && !joinCode.value) {
      joinCode.value = formatInviteCode(code)
    }
  },
  { immediate: true }
)

// While waiting, the partner joining arrives live (stores/live.ts watches
// couple_members for this couple), with a 60 s fallback check.
watch(
  () => (status.value === 'waiting' ? coupleId.value : null),
  (id) => (id ? liveStore.start(id) : liveStore.stop()),
  { immediate: true }
)

watch(
  () => liveStore.tick,
  () => checkIfPartnerJoined()
)

onMounted(load)

onBeforeUnmount(() => liveStore.stop())
</script>

<style scoped lang="scss">
.pairing-page {
  min-height: 100vh;
  padding: calc(24px + env(safe-area-inset-top)) 16px 24px;
  max-width: $tf-shell-max-width;
  margin: 0 auto;

  &__brand {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-weight: 800;
    font-size: 19px;
    margin-bottom: 16px;
  }

  &__logo {
    width: 34px;
    height: 34px;
  }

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

  &__code {
    font-family: monospace;
    font-size: 28px;
    letter-spacing: 3px;
    font-weight: 700;
    color: $tf-text-primary;
    background: $tf-bg;
    border-radius: 8px;
    padding: 14px 12px;
    margin-top: 20px;
    width: 100%;
  }

  &__expiry {
    font-size: 12px;
    color: $tf-text-secondary;
    margin-top: 8px;
  }

  &__divider {
    color: $tf-text-secondary;
    font-size: 12px;
    margin: 20px 0 8px;
  }

  .q-form {
    width: 100%;
    text-align: left;
  }
}
</style>
