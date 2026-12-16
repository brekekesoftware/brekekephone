// A call a colleague passed on (blind or attended transfer) reaches this phone with the
// colleague in From: the PBX sends no Referred-By or Diversion (seen 2026-12-16). PAL getTalkerInfo on the room lists who is in the call:
// one more person than this phone and From means the call was passed on, and that
// person is the real caller.
export type PbxTalker = { user?: string; uri_user?: string }

const userOf = (t: PbxTalker) => {
  if (t.user) {
    return t.user
  }
  // outside callers may come as a uri only: '"Name" <sip:0312345678@host'
  const m = /sip:([^@;>]+)/.exec(t.uri_user || '')
  return m?.[1] || t.uri_user || ''
}

export const findPassedOnCaller = (
  talkers: PbxTalker[] | PbxTalker | undefined | null,
  me: string,
  from: string,
) => {
  if (!Array.isArray(talkers) || !me || !from) {
    return ''
  }
  const users = [...new Set(talkers.map(userOf).filter(Boolean))]
  if (!users.includes(me)) {
    return ''
  }
  const others = users.filter(u => u !== me && u !== from)
  // more than one stranger: a conference, not one passed call
  return others.length === 1 ? others[0] : ''
}
