import '#/utils/callkeep'

import type { PushNotification as PN } from '@react-native-community/push-notification-ios'
import PushNotificationIOS from '@react-native-community/push-notification-ios'
import Voip from 'react-native-voip-push-notification'

import { ctx } from '#/stores/ctx'
import { createPnTokenHolder } from '#/utils/pnTokenHolder'
import { parse } from '#/utils/PushNotification-parse'

const voipToken = createPnTokenHolder('onVoipToken', () =>
  ctx.pnToken.syncForAllAccounts({ tokenChanged: true }),
)
const onVoipToken = (t: string) => {
  voipToken.set(t)
}

const apnsToken = createPnTokenHolder('onApnsToken', () =>
  ctx.pnToken.syncForAllAccounts({ tokenChanged: true }),
)
const onApnsToken = (t: string) => {
  apnsToken.set(t)
}

const onNotification = async (
  n0: PN | null,
  initApp: Function,
  isLocal = false,
) => {
  const withGetData: unknown = n0?.getData?.() || n0
  // custom fork of react-native-voip-push-notification to get callkeepUuid
  type Payload = {
    dictionaryPayload: {
      [k: string]: unknown
    }
    callkeepUuid: string
  }
  const withDictionaryPayload = withGetData as Payload | undefined
  let withCallKeepUuid = withGetData as { [k: string]: unknown } | undefined
  if (withDictionaryPayload?.dictionaryPayload) {
    withCallKeepUuid = withDictionaryPayload.dictionaryPayload
    withCallKeepUuid.callkeepUuid = withDictionaryPayload.callkeepUuid
  }
  await initApp()
  await parse(withCallKeepUuid, isLocal, isLocal)
}

export const PushNotification = {
  register: async (initApp: Function) => {
    initApp()

    Voip.addEventListener('register', onVoipToken)
    Voip.addEventListener('notification', ((n: any) =>
      onNotification(n as PN, initApp)) as any)
    Voip.addEventListener('didLoadWithEvents', ((
      e: { name: string; data: PN }[],
    ) => {
      if (!e?.length) {
        return
      }
      e.forEach(({ name, data }) => {
        if (name === 'RNVoipPushRemoteNotificationsRegisteredEvent') {
          if (typeof data === 'string') {
            onVoipToken(data)
          }
        } else if (name === 'RNVoipPushRemoteNotificationReceivedEvent') {
          onNotification(data, initApp)
        }
      })
    }) as any)
    Voip.registerVoipToken()

    PushNotificationIOS.addEventListener('register', onApnsToken)
    PushNotificationIOS.addEventListener('notification', (n: PN) =>
      onNotification(n, initApp),
    )
    PushNotificationIOS.addEventListener('localNotification', (n: PN) =>
      onNotification(n, initApp, true),
    )
    PushNotificationIOS.requestPermissions()

    const n0 = await PushNotificationIOS.getInitialNotification()
    onNotification(n0, initApp, true)
  },

  getToken: () => apnsToken.get(),
  getVoipToken: () => voipToken.get(),
  resetBadgeNumber: () => {
    PushNotificationIOS.setApplicationIconBadgeNumber(0)
  },
}
