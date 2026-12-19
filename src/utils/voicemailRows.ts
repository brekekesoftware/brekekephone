import type { PbxVoicemail } from '#/brekekejs'

export type VoicemailRow = {
  id: string
  number: string
  name: string
  time: number
  length: string
  seconds: number
  isNew: boolean
  isRecording: boolean
}

const two = (n: number) => String(n).padStart(2, '0')
const formatLength = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds) || 0)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}

export const toVoicemailRow = (
  v: PbxVoicemail,
  nameOf: (number: string) => string | undefined,
): VoicemailRow => {
  const number = /sips?:([^@;>]+)/.exec(v.from)?.[1] || v.from
  return {
    id: v.id,
    number,
    name: v['from-displayname'] || nameOf(number) || number,
    time: Number(v.time),
    length: formatLength(Number(v.length)),
    seconds: Math.max(0, Number(v.length) || 0),
    isNew: v.status === 'new',
    isRecording: v.type === 'call-recording',
  }
}

// board v01-recs: a row loaded before the PBX user list came has only its number:
// look the name up again (at render, so the row updates when the list comes)
export const voicemailName = (
  r: VoicemailRow,
  nameOf: (number: string) => string | undefined,
) => (r.name !== r.number ? r.name : nameOf(r.number) || r.number)

// new voicemails only: own call recordings are not messages left for the user
export const countNewVoicemails = (list: PbxVoicemail[] | undefined) =>
  (list || []).filter(v => v.status === 'new' && v.type !== 'call-recording')
    .length

// play clock under the seek bar: 0:12 / 1:05:03
export const playClock = formatLength

// PBX 3.20 has no PAL method for the sound: the user's own Admintool login gives it.
// The sound link must carry the same window id (_wn) as the login, else the PBX answers 403
// (dev01 2026-12-16: 4 of 4 WAV with _wn, 403 without).
export type VoicemailAudioServer = {
  host: string
  port: string | number
  tenant: string
  user: string
}
const gate = (s: VoicemailAudioServer) => `https://${s.host}:${s.port}/pbx/gate`
export const newWindowId = (now = Date.now()) => `_ws${now}_ws`
export const voicemailLoginRequest = (
  s: VoicemailAudioServer,
  password: string,
  wn: string,
) => ({
  url: gate(s),
  body: [
    ['bean', 'pbxadmin.web.PbxLogin'],
    ['operation', '~'],
    ['tenant', s.tenant],
    ['userid', s.user],
    ['passwd', password],
    ['_wn', wn],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&'),
})
export const voicemailAudioUrl = (
  s: VoicemailAudioServer,
  id: string,
  wn: string,
) =>
  `${gate(s)}?bean=pbxadmin.web.PbxMessageList&action=gate` +
  `&user=${encodeURIComponent(s.user)}&selvm=${encodeURIComponent(id)}` +
  `&operation=playvm2&_wn=${encodeURIComponent(wn)}`
