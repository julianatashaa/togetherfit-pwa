// The couple's check-in cadence is a fixed weekly one: every Thursday.
// Returns today if today is Thursday, otherwise the coming Thursday --
// i.e. the date the *current* check-in window is for.
export function getCurrentCheckInDate(): Date {
  const now = new Date()
  const daysUntilThursday = (4 - now.getDay() + 7) % 7
  const target = new Date(now)
  target.setDate(now.getDate() + daysUntilThursday)
  return target
}

// yyyy-mm-dd using local date parts, not toISOString() (which converts to
// UTC first and can shift the date by a day depending on local timezone) --
// this is what gets sent to weight_checkins.check_in_date, a plain `date`.
export function toDateOnly(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
