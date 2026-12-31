import '#/utils/callkeep'

import { isEmpty } from 'lodash'
import { AppRegistry, AppState } from 'react-native'
import type {
  Notification,
  Registered,
  RegistrationError,
} from 'react-native-notifications'
import { Notifications } from 'react-native-notifications'

import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { flagWhilePending } from '#/utils/flagWhilePending'
import { permNotifications } from '#/utils/permissions'
import { createPnTokenHolder } from '#/utils/pnTokenHolder'
import type { ParsedPn } from '#/utils/PushNotification-parse'
import { parse, parseNotificationData } from '#/utils/PushNotification-parse'

const fcmToken = createPnTokenHolder('onFcmToken', () =>
  ctx.pnToken.syncForAllAccounts({ tokenChanged: true }),
)
const onFcmToken = (t: string) => {
  fcmToken.set(t)
}

// BUG-1238: replaying an old call PN from the native cache runs signInByNotification,
// which switches account and hijacks/blocks the navigation the user actually asked for.
// Same expiry rule as callStore.onCallKeepDidDisplayIncomingCall.
const isStaleCallPn = async (n: ParsedPn) => {
  if (ctx.call.isCallRejected({ callkeepUuid: n.callkeepUuid, pnId: n.id })) {
    return true
  }
  const d = await ctx.account.findDataByPn(n)
  const pnExpires = Number(d?.pnExpires) || 50000
  return !!n.time && Date.now() - n.time > pnExpires
}

// a UC chat PN from the PBX can carry only `message` (no event): without this it never shows (G4, PNMA-004)
const isChatPnPayload = (p?: { [k: string]: unknown }) =>
  !isEmpty(p) &&
  !p?.title &&
  !p?.body &&
  !p?.callkeepUuid &&
  (p?.event === 'message' ||
    (!!p?.message && parseNotificationData(p)?.isCall === false))

const onNotification = async (
  n0: { [k: string]: unknown },
  initApp: Function,
  isClickAction?: boolean,
) => {
  try {
    await initApp()
    // app killed and woken by a data-only call PN: nothing was ever delivered to js
    // (no react context when fcm arrived, no tray notification to open), so
    // getInitialNotification resolves null and the native cache is the only source
    const isColdStartWithoutPayload = isEmpty(n0)
    const shouldReplayInitialCallPn =
      !!parseNotificationData(n0)?.id || isColdStartWithoutPayload
    const shouldFlushInitialChatPn = !isClickAction && isChatPnPayload(n0)
    if (
      !n0?.callkeepUuid &&
      (shouldReplayInitialCallPn || shouldFlushInitialChatPn)
    ) {
      // BUG-1238: only live call PNs are replayed, see isStaleCallPn. Replay on every
      // flush (not only shouldReplayInitialCallPn) so the chat flush above cannot drain
      // a live call PN and discard it. Sequential await: two concurrent replays would
      // race isSigningInByNotification and one would be dropped.
      getInitialNotifications().then(async ns => {
        for (const n of ns) {
          const p = parseNotificationData(n)
          if (!p?.id || !p.callkeepUuid || (await isStaleCallPn(p))) {
            console.log(
              `SIP PN debug: skip replay initial pn pnId=${p?.id} uuid=${p?.callkeepUuid}`,
            )
            continue
          }
          console.log(`SIP PN debug: replay initial call pn pnId=${p.id}`)
          await onNotification(n, initApp)
        }
      })
    }
    await parse(n0, false, isClickAction)
  } catch (err) {
    console.error('PushNotification.android.ts onNotification error:', err)
  }
}

const missedCallChannelId = 'missed_call'
// ids returned by postLocalNotification for the Missed call notices (this process only)
const missedCallNotificationIds: number[] = []

export const PushNotification = {
  register: async (initApp: Function) => {
    try {
      // board app-android-default-app: the start page says why while Android's dialog is up
      await flagWhilePending(BrekekeUtils.permDefaultDialer(), on => {
        ctx.account.askingDefaultDialer = on
      })
      // A4: woken by a push in the background there is no activity that can show
      // the permission prompt, request() rejects and initApp was skipped, so the call
      // on screen could not be answered. Skip it in the background, never
      // block initApp on it (permForCall asks again when the user opens the app)
      if (AppState.currentState !== 'background') {
        await permNotifications().catch(err =>
          console.error('PushNotification register permNotifications:', err),
        )
      }
      initApp()
      const hasPermissions: boolean =
        await Notifications.isRegisteredForRemoteNotifications()

      Notifications.registerRemoteNotifications()

      const events = Notifications.events()
      events.registerRemoteNotificationsRegistered((e: Registered) => {
        onFcmToken(e.deviceToken)
      })

      events.registerRemoteNotificationsRegistrationFailed(
        (e: RegistrationError) => {
          console.error('Failed to register remote notification', e)
        },
      )

      // set notification channel for normal case
      Notifications.setNotificationChannel({
        // have to set the default channel: channel_01
        // https://github.com/wix/react-native-notifications/issues/869#issuecomment-1157869452
        channelId: 'channel_01',
        name: ctx.global.productName,
        importance: 5,
        description: intl`${ctx.global.productName} notification channel`,
        // enableLights: true,
        enableVibration: true,
        // optional
        // groupId: 'my-group',
        // optional, will be presented in Android OS notification permission
        // groupName: 'My Group',
        // showBadge: true,
        // place this in android/app/src/main/res/raw/ding.mp3
        // soundFile: 'ding.mp3',
        vibrationPattern: [200, 1000],
      })

      // missed call notices: own channel, a channel's light cannot change once created
      Notifications.setNotificationChannel({
        channelId: missedCallChannelId,
        name: intl`Missed call`,
        importance: 5,
        description: intl`${ctx.global.productName} notification channel`,
        enableLights: true,
        lightColor: '#00FF00',
        enableVibration: true,
        vibrationPattern: [200, 1000],
      })

      // set notification channel for chat
      Notifications.setNotificationChannel({
        channelId: 'brekeke_chat',
        name: ctx.global.productName,
        importance: 5,
        description: intl`${ctx.global.productName} notification channel for chat`,
        // enableLights: true,
        enableVibration: true,
        // groupId: 'my-group',
        // groupName: 'My Group',
        // showBadge: true,
        soundFile: 'ding.mp3',
        vibrationPattern: [200, 1000],
      })

      // handle received PN
      events.registerNotificationReceivedForeground(
        (n: Notification, completion: Function) => {
          const payload = n.payload?.payload || n.payload
          onNotification(payload, initApp)
        },
      )

      events.registerNotificationOpened(
        (n: Notification, completion: Function, action: any) => {
          const payload =
            n.payload?.payload ||
            n.payload?.pushNotification?.payload ||
            n.payload?.pushNotification ||
            n.payload
          onNotification(payload, initApp, true)
        },
      )

      events.registerNotificationReceivedBackground((n: Notification) => {
        const payload = n.payload?.payload || n.payload
        onNotification(payload, initApp)
      })

      // if the app was launched by a push notification
      // this promise resolves to an object of type Notification
      await Notifications.getInitialNotification().then(n => {
        const payload = n?.payload?.payload || n?.payload
        onNotification(payload, initApp, true)
      })

      // we should be able to get fcm token without permission request
      if (!hasPermissions) {
        throw new Error(intl`Don't have Permissions`)
      }
    } catch (err) {
      console.error(
        'PushNotification register error: Failed to initialize push notification',
        err,
      )
    }
  },

  getToken: () => fcmToken.get(),
  resetBadgeNumber: () => {
    BrekekeUtils.cancelMissedCallNotifications()
    missedCallNotificationIds
      .splice(0)
      .forEach(id => Notifications.cancelLocalNotification(id))
  },
  addMissedCallNotificationId: (id: number) => {
    missedCallNotificationIds.push(id)
  },
  missedCallChannelId,
}

// TODO:
// { callUUID, handle, name }
AppRegistry.registerHeadlessTask(
  'RNCallKeepBackgroundMessage',
  () => () =>
    // https://github.com/react-native-webrtc/react-native-callkeep/blob/master/docs/android-installation.md
    Promise.resolve(undefined),
)

const getInitialNotifications = async () => {
  const n = await BrekekeUtils.getInitialNotifications()
  if (!n) {
    return []
  }
  try {
    const ns = JSON.parse(n) as string[]
    if (isEmpty(ns)) {
      return []
    }
    // handle push local notification for chat message
    ns.forEach(i => {
      const payload = JSON.parse(i) as { [k: string]: string | undefined }
      // check notification type chat message
      if (!isChatPnPayload(payload)) {
        return
      }
      const senderUserId = payload?.senderUserId
      const senderUserName = payload?.senderUserName
      const confId = payload?.confId
      ctx.chat.pushChatNotification(
        senderUserName || senderUserId || '',
        payload?.message || '',
        senderUserId || confId,
        !senderUserId,
        payload?.to || '',
      )
      // BUG-1238 #1: this drain is the first producer of the notification for that
      // message, so mark it or the UC unread reload posts a second one for the same
      // message once it connects (chatStore.pushMessages)
      ctx.chat.suppressNextLocalNotification(
        senderUserId || confId,
        payload?.message,
      )
    })

    return ns.map(s => JSON.parse(s) as { [k: string]: unknown })
  } catch (err) {
    console.error(`getInitialNotifications n=${n} error:`, err)
    return []
  }
}
