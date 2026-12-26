// Pure rules for the SIP sign-in key. No imports, so node can test them as code.

type KeyInfo = { sipAuth?: string; pbxSeq?: number }

// An app-made key (it has pbxSeq) is stale once PAL has logged in again after it was made:
// the PBX drops the old key then. A push-notification key has no pbxSeq and is never stale.
export const isSipKeyStale = (pn: KeyInfo, pbxLoginSeq: number) =>
  !!pn.sipAuth && typeof pn.pbxSeq === 'number' && pn.pbxSeq < pbxLoginSeq

// On a network switch drop an app-made key when nothing is using SIP.
export const shouldDropSipKeyOnSwitch = (p: {
  pn: KeyInfo
  hasCall: boolean
  sessionCount: number
  ringingPn: boolean
}) =>
  !!p.pn.sipAuth &&
  typeof p.pn.pbxSeq === 'number' &&
  !p.hasCall &&
  !p.sessionCount &&
  !p.ringingPn

// Retry once, only for a 407 on an outgoing call that is not answered or hung up.
export const shouldRetryCallOn407 = (p: {
  statusCode?: number
  incoming?: boolean
  answered?: boolean
  retried?: boolean
  hangingUp?: boolean
}) =>
  p.statusCode === 407 &&
  !p.incoming &&
  !p.answered &&
  !p.retried &&
  !p.hangingUp
