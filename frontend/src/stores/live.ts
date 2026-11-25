import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../composables/useSupabase'
import { evaluateMyRounds } from '../services/roundService'

// Live updates for the couple's data via Supabase Realtime (migration 021):
// a partner joining, a proposal changing, agreeing, a check-in, a penalty
// marked done, a round closing. Screens don't poll; they watch `tick` and
// reload when it changes.
//
// Privacy: Realtime only delivers a change to someone who can SELECT that
// row under RLS, so these subscriptions only ever carry the couple's own
// rows (see database/tests/test-realtime.mjs, scripts/verify-realtime.mjs).
//
// Fallbacks:
//   * while the channel isn't connected, tick every 60 s;
//   * a round doesn't close by itself at 23:59 unless cron is on, so
//     `closeRoundAt(endsAt)` sets a timer that evaluates it at that moment
//     (the change then arrives here like any other).
const FALLBACK_MS = 60_000
const DEBOUNCE_MS = 300

export const useLiveStore = defineStore('live', () => {
  const tick = ref(0)
  const connected = ref(false)

  let channel: RealtimeChannel | null = null
  let channelCoupleId: string | null = null
  let fallbackTimer: ReturnType<typeof setInterval> | undefined
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let roundTimer: ReturnType<typeof setTimeout> | undefined
  let roundTimerFor: string | null = null

  function bump() {
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => tick.value++, DEBOUNCE_MS)
  }

  function startFallback() {
    if (!fallbackTimer) fallbackTimer = setInterval(() => tick.value++, FALLBACK_MS)
  }

  function stopFallback() {
    clearInterval(fallbackTimer)
    fallbackTimer = undefined
  }

  // Idempotent: calling again for the same couple does nothing.
  function start(coupleId: string) {
    if (channel && channelCoupleId === coupleId) return
    stop()

    channelCoupleId = coupleId
    startFallback() // until the channel confirms it's subscribed

    const filter = `couple_id=eq.${coupleId}`
    channel = supabase
      .channel(`couple-${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'couple_members', filter }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rounds', filter }, bump)
      // Penalty change requests and answers (023).
      .on('postgres_changes', { event: '*', schema: 'public', table: 'round_penalty_changes', filter }, bump)
      // These two have no couple_id column to filter on; RLS limits them to
      // the couple's own rows anyway.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'round_partners' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'round_weigh_ins' }, bump)
      .subscribe((status) => {
        connected.value = status === 'SUBSCRIBED'
        if (connected.value) {
          stopFallback()
          bump() // catch anything that changed while we were connecting
        } else {
          startFallback()
        }
      })
  }

  function stop() {
    if (channel) supabase.removeChannel(channel)
    channel = null
    channelCoupleId = null
    connected.value = false
    stopFallback()
    clearTimeout(roundTimer)
    roundTimerFor = null
  }

  // Evaluate the running round right after it ends, so the result shows up
  // live instead of on the next app open.
  function closeRoundAt(endsAt: string | null) {
    if (endsAt === roundTimerFor) return
    clearTimeout(roundTimer)
    roundTimerFor = endsAt
    if (!endsAt) return

    const ms = new Date(endsAt).getTime() - Date.now() + 2000
    // setTimeout can't wait longer than ~24.8 days; a monthly round is
    // re-armed by the next screen load or tick anyway.
    if (ms < 0 || ms > 2 ** 31 - 1) return

    roundTimer = setTimeout(async () => {
      try {
        await evaluateMyRounds()
      } finally {
        tick.value++
      }
    }, ms)
  }

  return { tick, connected, start, stop, closeRoundAt }
})
