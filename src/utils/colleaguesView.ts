// What the Colleagues page shows (boards contacts-loading, contacts-empty,
// contacts-no-results, contacts-no-online). Before the list has arrived once
// since sign in, an empty list means "not here yet", not "nobody": wait with
// Loading…, unless the PBX connection failed (the connection line says why).
export type ColleaguesView =
  'list' | 'loading' | 'noResults' | 'noOnline' | 'noContacts'

export const colleaguesView = (o: {
  shown: number
  total: number
  q: string
  loaded: boolean
  pbxState: string
}): ColleaguesView => {
  if (o.shown) {
    return 'list'
  }
  if (
    !o.total &&
    !o.loaded &&
    o.pbxState !== 'failure' &&
    o.pbxState !== 'stopped'
  ) {
    return 'loading'
  }
  if (o.q) {
    return 'noResults'
  }
  return o.total ? 'noOnline' : 'noContacts'
}
