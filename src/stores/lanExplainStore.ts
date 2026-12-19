// board v04-ask (proposal v2.19 04): the explain page shown before Android 17 asks for the
// local network permission; drawn by LanExplainRoot (components/PermissionAsk.tsx)
import { action, observable } from 'mobx'
import { check, PERMISSIONS } from 'react-native-permissions'

import { checkLocalNetwork, requestLocalNetwork } from '#/utils/localNetwork'

export const lanExplain = observable.box<((ok: boolean) => void) | null>(null, {
  deep: false,
})

export const closeLanExplain = action((ok: boolean) => {
  const resolve = lanExplain.get()
  lanExplain.set(null)
  resolve?.(ok)
})

export const showLanExplain = () =>
  new Promise<boolean>(
    action(resolve => {
      lanExplain.set(resolve)
    }),
  )

// sign in by hand to a PBX on the LAN while Android 17 blocks it: explain, then Android's dialog.
// 'not-needed' (iOS, Android 16 or lower, target below 37, internet host) shows nothing.
// Not now goes on with the sign in: the account page then says the local network is not allowed.
export const askLocalNetworkBeforeSignIn = async (host?: string | null) => {
  if ((await checkLocalNetwork(host)) !== 'denied') {
    return
  }
  // Local network shares the Nearby devices group with Bluetooth, which sign in already needs:
  // when it is allowed Android grants this with no question (developer.android.com
  // /privacy-and-security/local-network-permission, 'Pre-granted'), so the page would promise
  // a question that never comes. Emulator 37 granted it twice with no dialog (A43 F1).
  const nearby = await check(PERMISSIONS.ANDROID.BLUETOOTH_CONNECT).catch(
    () => 'denied',
  )
  if (nearby === 'granted') {
    await requestLocalNetwork()
    return
  }
  if (await showLanExplain()) {
    await requestLocalNetwork()
  }
}
