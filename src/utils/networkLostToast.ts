import { AppState } from 'react-native'

import { ctx } from '#/stores/ctx'
import { intlDebug } from '#/stores/intl'

// several calls can be lost while the app is away: one toast for them
let waiting = false

const show = () =>
  // always: the offline banner is usually up then, and says nothing about the call
  ctx.toast.error(
    { message: intlDebug`Call ended: the network was lost` },
    undefined,
    true,
  )

// a toast shown while the app is behind (or behind the Android call screen) is never
// seen: wait for the next return to the app
export const showNetworkLostToast = () => {
  if (AppState.currentState === 'active') {
    show()
    return
  }
  if (waiting) {
    return
  }
  waiting = true
  const sub = AppState.addEventListener('change', state => {
    if (state !== 'active') {
      return
    }
    sub.remove()
    waiting = false
    show()
  })
}
