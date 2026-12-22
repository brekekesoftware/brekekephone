// how long after it was sent a call push can still belong to a ringing call
const defaultPnExpires = 50000

export const isPnExpired = (
  time: number,
  pnExpires: unknown,
  now: number,
): boolean => !!time && now > time + (Number(pnExpires) || defaultPnExpires)

// APNs can deliver the push of an ended call late, for example right after the app is
// opened again. Such a push must not take the user off the account they chose since.
export const isExpiredPnOfOtherAccount = (p: {
  expired: boolean
  pnAccount: string
  // signed in now, or else the last one signed in
  userAccount?: string
}): boolean => p.expired && !!p.userAccount && p.userAccount !== p.pnAccount
