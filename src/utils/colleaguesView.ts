// What the Colleagues page shows (boards contacts-loading, contacts-empty,
// contacts-no-results, contacts-no-online, contacts-load-failed). Before the list
// has arrived once since sign in, an empty list means "not here yet", not "nobody":
// wait with Loading…. When the list did not come (its load failed, or the PBX
// connection is down) it says so with Try again, not "No contacts yet".
export type ColleaguesView =
  'list' | 'loading' | 'noResults' | 'noOnline' | 'noContacts' | 'failed'

// The PBX link is down: stopped/failed, or a try failed since the last success and the
// app is in its retry loop ('waiting' / 'connecting' again; offline start)
export const isPbxDown = (pbxState: string, pbxFailures = 0) =>
  pbxState === 'failure' ||
  pbxState === 'stopped' ||
  (pbxState !== 'success' && pbxFailures > 0)

export const colleaguesView = (o: {
  shown: number
  total: number
  q: string
  loaded: boolean
  failed: boolean
  pbxState: string
  pbxFailures?: number
}): ColleaguesView => {
  if (o.shown) {
    return 'list'
  }
  const pbxDown = isPbxDown(o.pbxState, o.pbxFailures)
  if (!o.total && (o.failed || pbxDown)) {
    return 'failed'
  }
  if (!o.total && !o.loaded) {
    return 'loading'
  }
  if (o.q) {
    return 'noResults'
  }
  return o.total ? 'noOnline' : 'noContacts'
}
