// The phonebook list call gives names only; the numbers come from reading each
// contact. A reload (first page again) must not blank the numbers already read:
// keep the old info under the fresh row until the contact is read again.
type Row = {
  id: string
  info?: { [k: string]: string }
  loaded?: boolean
}

export const keepPbNumbers = <T extends Row>(old: T[], fresh: T[]): T[] => {
  const byId = new Map(old.map(o => [o.id, o]))
  return fresh.map(p => {
    const o = byId.get(p.id)
    if (!o?.info) {
      return p
    }
    return { ...p, info: { ...o.info, ...p.info }, loaded: false }
  })
}
