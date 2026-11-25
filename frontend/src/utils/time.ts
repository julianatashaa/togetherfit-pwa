// Round times are exact instants (timestamptz) and are always shown in the
// COUPLE's time zone (couples.timezone, default Asia/Kuala_Lumpur), not the
// phone's -- so both partners see the same deadline even if one travels.
// en-MY gives "Wed, 2 Dec, 11:59 pm MYT".

export const DEFAULT_TIMEZONE = 'Asia/Kuala_Lumpur'

const LOCALE = 'en-MY'

export function formatRoundTime(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short'
  }).format(new Date(iso))
}

export function formatRoundDate(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(iso)
  )
}

// "3d 4h left", "5h 12m left", "8m left", or "ended".
export function timeLeft(iso: string, now: Date = new Date()): string {
  const ms = new Date(iso).getTime() - now.getTime()
  if (ms <= 0) return 'ended'

  const minutes = Math.floor(ms / 60000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60

  if (days > 0) return `${days}d ${hours}h left`
  if (hours > 0) return `${hours}h ${mins}m left`
  return `${Math.max(1, mins)}m left`
}
