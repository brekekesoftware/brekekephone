// a push token can change while the app runs (FCM / PushKit / APNs rotate it):
// keep the newest one and tell the caller, so the PBX gets the new token
export const createPnTokenHolder = (name: string, onChange: () => void) => {
  let current = ''
  let resolveFirst: (t: string) => void = () => undefined
  const first = new Promise<string>(r => {
    resolveFirst = r
  })
  const set = (t: unknown) => {
    if (!t || typeof t !== 'string') {
      console.error(`PN token debug: ${name} empty or not string`, t)
      return 'invalid'
    }
    if (!current) {
      current = t
      resolveFirst(t)
      return 'first'
    }
    if (t === current) {
      return 'same'
    }
    console.log(`PN token debug: ${name} changed old=${current} new=${t}`)
    current = t
    onChange()
    return 'changed'
  }
  const get = () => (current ? Promise.resolve(current) : first)
  return { set, get }
}
