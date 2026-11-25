// Invite codes are stored as 8 characters (see generate_invite_code() in
// migration 014) and shown as two groups of four, "K7MQ-2XPA", which is
// easier to read out loud or copy by hand. The server ignores dashes,
// spaces and case, so either form can be typed back in.
export function formatInviteCode(code: string): string {
  const clean = normalizeInviteCode(code)
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean
}

export function normalizeInviteCode(code: string): string {
  return code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

export function inviteLink(code: string): string {
  return `${window.location.origin}/join/${normalizeInviteCode(code)}`
}
