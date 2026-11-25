import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

// "Install app" state. Android / desktop Chrome & Edge fire
// `beforeinstallprompt` (captured early by boot/pwa.ts) and we can show
// their native install dialog. iPhone/iPad Safari has no such event, so we
// show a short "Add to Home Screen" guide instead. No push notifications.

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'tf-install-banner-dismissed'

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export const useInstallStore = defineStore('install', () => {
  const deferred = ref<BeforeInstallPromptEvent | null>(null)
  const installed = ref(false)
  const bannerDismissed = ref(readDismissed())
  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)

  const isStandalone = computed(
    () =>
      installed.value ||
      (typeof window !== 'undefined' &&
        (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true))
  )

  const isIos = computed(() => {
    if (typeof navigator === 'undefined') return false
    const ua = navigator.userAgent
    // iPadOS 13+ reports itself as a Mac with touch.
    return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  })

  const canPrompt = computed(() => !!deferred.value && !isStandalone.value)
  const showIosGuide = computed(() => isIos.value && !isStandalone.value)
  // Something to offer at all on this device?
  const installable = computed(() => canPrompt.value || showIosGuide.value)
  const showBanner = computed(() => installable.value && !bannerDismissed.value)

  function capture(event: Event) {
    event.preventDefault() // we show our own button instead of the mini-infobar
    deferred.value = event as BeforeInstallPromptEvent
  }

  async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    const event = deferred.value
    if (!event) return 'unavailable'
    await event.prompt()
    const { outcome } = await event.userChoice
    deferred.value = null // the event can only be used once
    if (outcome === 'accepted') installed.value = true
    return outcome
  }

  function dismissBanner() {
    bannerDismissed.value = true
    try {
      window.localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // fine: it just may show again next visit
    }
  }

  function markInstalled() {
    installed.value = true
    deferred.value = null
  }

  function setOnline(value: boolean) {
    online.value = value
  }

  return {
    online,
    isIos,
    isStandalone,
    canPrompt,
    showIosGuide,
    installable,
    showBanner,
    capture,
    promptInstall,
    dismissBanner,
    markInstalled,
    setOnline
  }
})
