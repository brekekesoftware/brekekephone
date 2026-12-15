import type { PbxVoicemail } from '#/brekekejs'

export type VoicemailRow = {
  id: string
  number: string
  name: string
  time: number
  length: string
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
    isNew: v.status === 'new',
    isRecording: v.type === 'call-recording',
  }
}

// new voicemails only: own call recordings are not messages left for the user
export const countNewVoicemails = (list: PbxVoicemail[] | undefined) =>
  (list || []).filter(v => v.status === 'new' && v.type !== 'call-recording')
    .length
