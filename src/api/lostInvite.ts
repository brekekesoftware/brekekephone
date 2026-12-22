// jssip ends an outgoing call by itself when its socket dies, and the CANCEL it writes to that socket
// is lost: the other phone rings on until the pbx gives up (240 s). Keep that CANCEL and send it once
// the same account is registered again. It lives at module level: the UA may be replaced in between.

const keepMs = 180000
const maxSends = 3

type LostCancel = { key: string; text: string; at: number; sends: number }

let lost: LostCancel[] = []

// the CANCEL jssip itself would send for this INVITE, without sending it or changing any state
const buildCancel = (t: any): string => {
  let text = ''
  const probe = Object.create(t)
  probe.transport = {
    send: (m: unknown) => {
      text = String(m)
      return true
    },
  }
  probe.cancel()
  return text
}

const sendLostCancels = (ua: any, key: string) => {
  lost = lost.filter(e => Date.now() - e.at < keepMs)
  lost
    .filter(e => e.key === key)
    .forEach(e => {
      // false: the socket is down again, this one does not count
      if (ua._transport?.send(e.text)) {
        e.sends++
        // warn: the debug log of a release build keeps it
        console.warn(
          'SIP PN debug: late CANCEL sent for a call lost with its socket',
        )
      }
    })
  lost = lost.filter(e => e.sends < maxSends)
}

// key: the sip account (user, host, port). A CANCEL names one INVITE, so it cannot end another call
export const watchLostInvite = (ua: any, key: string) => {
  ua.on('newTransaction', (e: any) => {
    const t = e?.transaction
    // first INVITE only: a re-INVITE has a To tag, and its CANCEL would not end the call
    if (t?.type !== 'ict' || /;\s*tag=/i.test(t.request.getHeader('to'))) {
      return
    }
    // set while the INVITE is ringing, the only time a CANCEL is allowed
    let cancel = ''
    t.on('stateChanged', () => {
      if (t.state === t.C.STATUS_PROCEEDING) {
        cancel ||= buildCancel(t)
        return
      }
      // a final response moves it to another state first; straight from ringing to TERMINATED is a
      // transport error
      if (t.state === t.C.STATUS_TERMINATED && cancel) {
        console.warn('SIP PN debug: ringing INVITE lost with its socket')
        lost.push({ key, text: cancel, at: Date.now(), sends: 0 })
      }
      cancel = ''
    })
  })
  ua.on('registered', () => sendLostCancels(ua, key))
}
