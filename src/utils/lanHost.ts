// Android 17 local network permission (proposal v2.19 04): is this PBX host on the local network?
// Same rules as android .../utils/LocalNetwork.java isLanHost. A text check only, no DNS lookup
// (a lookup at every start would slow the start), so a public name that points to a private
// address inside the office is not caught here.
export const isLanHost = (host?: string | null): boolean => {
  if (!host) {
    return false
  }
  let h = host.trim().toLowerCase()
  if (h.startsWith('[') && h.endsWith(']')) {
    h = h.slice(1, -1)
  }
  if (h.endsWith('.')) {
    h = h.slice(0, -1)
  }
  if (!h || h === 'localhost') {
    return false
  }
  if (h.includes(':')) {
    // IPv6: unique local fc00::/7 and link local fe80::/10
    return (
      h.startsWith('fc') || h.startsWith('fd') || /^fe[89ab][0-9a-f]?:/.test(h)
    )
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (m) {
    const a = +m[1]
    const b = +m[2]
    return (
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    )
  }
  return h.endsWith('.local') || !h.includes('.')
}
