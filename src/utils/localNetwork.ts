// Android 17 local network permission (proposal v2.19 04), for the explanation screen and the
// account status line. Native side: android .../BrekekeLocalNetwork.java and utils/LocalNetwork.java.
// While the app targets API 36 or lower every check answers 'not-needed': Android still lets the app
// reach the LAN through the internet permission, and Google says not to ask before targeting 37.
import { NativeModules, Platform } from 'react-native'

import { isLanHost } from '#/utils/lanHost'

export type LocalNetworkState = 'not-needed' | 'allowed' | 'denied'

type TBrekekeLocalNetwork = {
  check(host: string): Promise<LocalNetworkState>
  request(): Promise<boolean>
  openSettings(): void
}

const m = (): TBrekekeLocalNetwork | undefined =>
  Platform.OS === 'android'
    ? (NativeModules.BrekekeLocalNetwork as TBrekekeLocalNetwork | undefined)
    : undefined

// cheap, no network: call it at account save, sign in and when LPC is turned on, not at every start
export const checkLocalNetwork = async (
  host?: string | null,
): Promise<LocalNetworkState> => {
  const n = m()
  if (!n || !host || !isLanHost(host)) {
    return 'not-needed'
  }
  try {
    return await n.check(host)
  } catch (err) {
    console.error('checkLocalNetwork error:', err)
    return 'not-needed'
  }
}

// call after the app's own explanation screen: shows the Android dialog, or the app's
// permission page when Android will not show its dialog again; true when allowed
export const requestLocalNetwork = async (): Promise<boolean> => {
  const n = m()
  if (!n) {
    return true
  }
  try {
    return await n.request()
  } catch (err) {
    console.error('requestLocalNetwork error:', err)
    return false
  }
}

export const openLocalNetworkSettings = () => m()?.openSettings()
