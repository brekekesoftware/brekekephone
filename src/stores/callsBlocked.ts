// Android: with Phone access (READ_PHONE_NUMBERS) off, BrekekeMessagingService drops every call push
// (BrekekeMessagingService.java checkReadPhonePermission), so calls never ring. Board incoming-blocked:
// Recents shows 'Calls are blocked' + Settings while that is so (CallsBlockedBanner).
import { action, observable } from 'mobx'
import { AppState } from 'react-native'
import { check, PERMISSIONS } from 'react-native-permissions'

import { isAndroid } from '#/config'

export const callsBlocked = observable({ on: false })

const setOn = action((v: boolean) => {
  callsBlocked.on = v
})

export const markCallsBlocked = () => setOn(true)

export const refreshCallsBlocked = async () => {
  if (!isAndroid) {
    return
  }
  try {
    const r = await check(PERMISSIONS.ANDROID.READ_PHONE_NUMBERS)
    setOn(r !== 'granted')
  } catch (err) {
    console.error('refreshCallsBlocked', err)
  }
}

// back from Android Settings: the banner goes as soon as Phone is allowed
let watching = false
export const watchCallsBlocked = () => {
  if (!isAndroid || watching) {
    return
  }
  watching = true
  void refreshCallsBlocked()
  AppState.addEventListener('change', s => {
    if (s === 'active') {
      void refreshCallsBlocked()
    }
  })
}
