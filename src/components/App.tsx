import NetInfo from '@react-native-community/netinfo'
import { debounce } from 'lodash'
import { reaction, runInAction } from 'mobx'
import { observer } from 'mobx-react'
import { useEffect } from 'react'
import {
  ActivityIndicator,
  AppState,
  DeviceEventEmitter,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from 'react-native'
import BootSplash from 'react-native-bootsplash'

import type { Sip } from '#/brekekejs'
import { AnimatedSize } from '#/components/AnimatedSize'
import { CallBar } from '#/components/CallBar'
import { CallNotify } from '#/components/CallNotify'
import { CallVideos } from '#/components/CallVideos'
import { CallVoices } from '#/components/CallVoices'
import { ChatGroupInvite, UnreadChatNoti } from '#/components/ChatGroupInvite'
import { PhonebookAddItem } from '#/components/PhonebookAddItem'
import { AudioPlayer, RnStatusBar, RnText } from '#/components/Rn'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { RootView } from '#/components/RootView'
import { ToastRoot } from '#/components/ToastRoot'
import { v } from '#/components/variables'
import { defaultTimeout, isIos, isWeb } from '#/config'
import { isEmbed } from '#/embed/polyfill'
import { Page2StepVerification } from '#/pages/Page2StepVerification'
import { RenderAllCalls } from '#/pages/PageCallManage'
import { PageCustomPageView } from '#/pages/PageCustomPageView'
import { getLastSignedInId } from '#/stores/accountStore'
import {
  isFirstRunFromLocalStorage,
  saveFirstRunToLocalStorage,
} from '#/stores/appStore'
import { hasRingingCallWithSipPn } from '#/stores/AuthSIP'
import { ctx } from '#/stores/ctx'
import { RnAlert } from '#/stores/RnAlert'
import { RnAlertRoot } from '#/stores/RnAlertRoot'
import { RnPickerRoot } from '#/stores/RnPickerRoot'
import { RnStacker } from '#/stores/RnStacker'
import { RnStackerRoot } from '#/stores/RnStackerRoot'
import { shouldDropSipKeyOnSwitch } from '#/stores/sipKey'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { setupCallKeepEvents } from '#/utils/callkeep'
import { isAlreadyHandleFirstOpen } from '#/utils/deeplink'
import { getConnectionStatus } from '#/utils/getConnectionStatus'
import { checkPermForCall, permForCall } from '#/utils/permissions'
import { PushNotification } from '#/utils/PushNotification'
import { registerOnUnhandledError } from '#/utils/registerOnUnhandledError'
import { waitOpenInBrowserChoice } from '#/utils/waitOpenInBrowserChoice'
import { waitTimeout } from '#/utils/waitTimeout'
import { webPromptPermission } from '#/utils/webPromptPermission'

// an incoming call still rings (or its answer is not confirmed yet): its INVITE came on the
// current socket, so the PBX sends its CANCEL/ACK there; moving now ends it (A7 N106)
const hasUnconfirmedIncoming = (phone: Sip | undefined) =>
  Object.values(phone?.getSessionTable() || {}).some(
    s =>
      s.rtcSession?.direction === 'incoming' && !s.rtcSession.isEstablished(),
  )

// a socket opened right after wifi is back can hang until the 60 s connect timeout (iOS, likely no
// route yet), while a new socket connects in 2 s
const retryHungConnect = (
  transport: any,
  isNeeded: () => boolean,
  triesLeft = 2,
) => {
  const ws = transport.socket?._ws
  const watch = { ws, triesLeft }
  transport.hungWatch = watch
  if (!triesLeft) {
    return
  }
  BackgroundTimer.setTimeout(() => {
    // replaced by a later watch, connected, or stopped on purpose
    if (
      transport.hungWatch !== watch ||
      transport.isConnected() ||
      transport.close_requested ||
      !isNeeded()
    ) {
      return
    }
    // JsSIP sleeps before its next try or already made its own new socket: watch on
    if (!transport.isConnecting() || transport.socket?._ws !== ws) {
      retryHungConnect(transport, isNeeded, triesLeft)
      return
    }
    console.log('SIP PN debug: the connect hangs, connect sip again')
    transport.disconnect()
    // Android can not close a socket which is still connecting: close it if it opens later
    if (ws) {
      ws.onopen = () => ws.close()
    }
    transport.connect()
    retryHungConnect(transport, isNeeded, triesLeft - 1)
  }, 10000)
}

// the current WebSockets of the sound and the video client
const sipSockets = (phone: Sip | undefined): unknown[] =>
  [phone?._ua, phone?._vua]
    .map(ua => (ua?._transport as any)?.socket?._ws)
    .filter(ws => ws)

const reconnectSip = (
  phone: Sip | undefined,
  isNetworkSwitch: boolean,
  isRepeat = false,
  deadSockets?: Set<unknown>,
) => {
  ;[phone?._ua, phone?._vua].forEach(ua => {
    const transport = ua?._transport
    if (!transport) {
      return
    }
    const isMove = isNetworkSwitch || !!deadSockets?.has(transport.socket?._ws)
    const isNeeded = () => ctx.sip.phone === phone
    // a repeat keeps the tries which are left; a new network return starts again, but a connect
    // still watched keeps its timer, so that repeated network events can not put it off for ever
    const watch = (transport as any).hungWatch
    const tries = isRepeat ? watch?.triesLeft : undefined
    if (!isMove && transport.isConnected()) {
      return
    }
    if (!isMove && transport.isConnecting()) {
      // a connect already running when the network returns can hang too
      if (
        watch?.ws !== transport.socket?._ws ||
        (!watch.triesLeft && !isRepeat)
      ) {
        retryHungConnect(transport, isNeeded, tries)
      }
      return
    }
    if (isMove) {
      // Android can not close a socket which is still connecting: close it if it opens later
      const ws: WebSocket | false =
        transport.isConnecting() && (transport.socket?._ws as WebSocket)
      transport.disconnect()
      if (ws) {
        ws.onopen = () => ws.close()
      }
    }
    console.log('SIP PN debug: connect sip at once after the network returns')
    if (transport.recovery_timer) {
      clearTimeout(transport.recovery_timer)
      transport.recovery_timer = null
    }
    transport.connect()
    retryHungConnect(transport, isNeeded, tries)
  })
}

let deferredMoveTimer = 0

const initApp = async () => {
  await ctx.intl.wait()

  const checkHasCall = () =>
    Object.keys(ctx.call.callkeepMap).length ||
    ctx.sip.phone?.getSessionCount() ||
    ctx.call.calls.length
  const checkWakeFromPN = () => ctx.auth.sipPn.sipAuth
  const hasCallOrWakeFromPN = checkHasCall() || checkWakeFromPN()

  const autoLogin = async () => {
    // skip when a notification-triggered sign-in is switching accounts — autoLogin
    // would re-sign-in the old account and race the switch (BUG-1250)
    if (ctx.auth.isSigningInByNotification) {
      return
    }
    // skip autoLogin when MFA modal is showing
    const cau = ctx.auth.getCurrentAccount()
    if (cau && ctx.account.isAccountInMFA(cau)) {
      return
    }
    if (!(await checkPermForCall())) {
      ctx.nav.goToPageAccountSignIn()
      return
    }
    const d = await getLastSignedInId(true)
    const a = await ctx.account.findByUniqueId(d.id)
    // re-check after the awaits above — the PN sign-in may have started meanwhile
    if (ctx.auth.isSigningInByNotification) {
      return
    }
    if (d.autoSignInBrekekePhone && (await ctx.auth.signIn(a, true))) {
      console.log('App navigated by auto signin')
      // already navigated
    } else {
      // skip move to page index if there is no account
      const screen = RnStacker.stacks[RnStacker.stacks.length - 1]
      const ca = ctx.account.accounts.length
      if (!ca && screen && screen.name === 'PageAccountCreate') {
        return
      }
      ctx.nav.goToPageIndex()
    }
  }

  registerOnUnhandledError(unexpectedErr => {
    // must wrap in setTimeout avoid mobx error state change when rendering
    BackgroundTimer.setTimeout(
      () => RnAlert.error({ unexpectedErr }),
      defaultTimeout,
    )
    return false
  })

  // android only, via incallmanager lib
  DeviceEventEmitter.addListener('Proximity', data => {
    if (!data?.isNear) {
      ctx.pbx.ping()
    }
  })

  AppState.addEventListener('change', async () => {
    // to check and reconnect pbx
    if (AppState.currentState === 'active') {
      ctx.call.fgAt = Date.now()
    } else if (AppState.currentState === 'background') {
      ctx.call.bgAt = Date.now()
    }

    if (AppState.currentState !== 'active') {
      return
    }

    ctx.auth.resetRetryCounters()
    ctx.call.onCallKeepAction()
    ctx.call.updateLoudSpeakerStatus()
    ctx.pbx.ping()
    ctx.pnToken.syncForAllAccounts()
    void ctx.auth.processPendingCustomPageEvents()

    const refusedPn = ctx.auth.takeRefusedPnSignIn()
    if (
      (Platform.OS === 'android' && !isAlreadyHandleFirstOpen()) ||
      (refusedPn && !ctx.auth.signedInId)
    ) {
      await autoLogin()
    }

    if (checkHasCall()) {
      return
    }
    if (checkWakeFromPN()) {
      // ensure Linking listener is re-registered and handle deeplink
      // after MainActivity is destroyed and the app is reopened
      if (Platform.OS === 'android' && !isAlreadyHandleFirstOpen()) {
        await ctx.auth.handleUrlParams()
      }
      return
    }
    if (await ctx.auth.handleUrlParams()) {
      return
    }

    if (
      !hasCallOrWakeFromPN &&
      ctx.auth.signedInId &&
      !(await checkPermForCall(
        false,
        ctx.auth.getCurrentAccount()?.pushNotificationEnabled,
      ))
    ) {
      ctx.auth.signOut()
      return
    }
    // with ios when wakekup app, currentState will be 'unknown' first then 'active'
    // https://github.com/facebook/react-native-website/issues/273
    if (!isIos) {
      return
    }
    await autoLogin()
  })

  let lastNetType = ''
  // the SIP sockets open when the network went away: on another network they are dead, but can
  // still say connected for minutes
  let socketsAtDrop = new Set<unknown>()
  NetInfo.addEventListener(({ isConnected, type }) => {
    // after cellular -> wifi Android lingers the cellular network 30 s then kills the sockets opened
    // on it; isConnected stays true, so without this the app is unreachable until JsSIP back-off
    const isNetworkSwitch =
      !!isConnected &&
      ctx.auth.hasInternetConnected === true &&
      !!lastNetType &&
      type !== lastNetType
    const isOtherNetwork = !!lastNetType && type !== lastNetType
    if (isConnected) {
      lastNetType = type
    }
    if (ctx.auth.hasInternetConnected === isConnected && !isNetworkSwitch) {
      return
    }
    const wasDown = ctx.auth.hasInternetConnected === false
    const isBackAfterDrop = wasDown || isNetworkSwitch
    ctx.auth.hasInternetConnected = isConnected
    console.log(
      `NetInfo debug: isConnected=${isConnected} type=${type} pbxState=${ctx.auth.pbxState} sipState=${ctx.auth.sipState}`,
    )
    if (!isConnected) {
      socketsAtDrop = new Set(sipSockets(ctx.sip.phone))
      return
    }
    const deadSockets =
      wasDown && isOtherNetwork ? socketsAtDrop : new Set<unknown>()
    socketsAtDrop = new Set()
    ctx.auth.resetRetryCounters()
    // the PBX drops the app-made SIP key when PAL logs in again on the new network:
    // drop it so SIP waits for the new PAL login and signs in with a key made after it
    if (
      isBackAfterDrop &&
      shouldDropSipKeyOnSwitch({
        pn: ctx.auth.sipPn,
        hasCall: !!ctx.call.calls.length,
        sessionCount: ctx.sip.phone?.getSessionCount() || 0,
        ringingPn: hasRingingCallWithSipPn(),
      })
    ) {
      console.log('SIP PN debug: network switch drops the sip key')
      ctx.auth.sipPn = {}
    }
    // sockets opened before a drop can stay open but dead after it; the PBX then never gets
    // this app's 200 OK and the answered call never connects (wifi C4)
    // also cut a PBX retry back-off still sleeping (up to 15 s), so it logs in now
    if (
      ctx.auth.pbxState === 'waiting' ||
      (isBackAfterDrop && ctx.auth.pbxState === 'success')
    ) {
      ctx.auth.pbxState = 'stopped'
    }
    // with push on the push brings the notices, and a sign-in from the background would
    // take the login from the phone in use
    const isPushOff = !ctx.auth.getCurrentAccount()?.pushNotificationEnabled
    // chat dead after a drop gives no notice: sign it in again, unless it could not sign in
    if (
      wasDown &&
      isPushOff &&
      AppState.currentState !== 'active' &&
      !ctx.auth.pbxLoginFromAnotherPlace &&
      !ctx.auth.pbxLoginRejected &&
      !ctx.auth.ucLoginFromAnotherPlace &&
      !ctx.auth.ucMfaRejected &&
      !ctx.auth.isSignInByNotification
    ) {
      // disconnect first: else its ping timeout sets 'failure' while PBX still signs in
      ctx.uc.disconnect()
      ctx.auth.ucState = 'stopped'
    }
    if (isBackAfterDrop && isPushOff) {
      ctx.auth.retryInBackground()
    }
    // a sign-in hanging on a socket of the old network would wait about 30 s for its timeout
    const isSignInStuck =
      ctx.auth.sipState === 'connecting' &&
      sipSockets(ctx.sip.phone).some(ws => deadSockets.has(ws))
    if (
      isBackAfterDrop &&
      (ctx.auth.sipState === 'success' || isSignInStuck) &&
      !ctx.call.calls.length &&
      !ctx.sip.phone?.getSessionCount()
    ) {
      ctx.auth.sipState = 'stopped'
      // the old client's later stop must not set "failure", which in background blocks sign in
      ctx.sip.phone?._removeEventListenerPhoneStatusChange?.()
      // stop the hanging client
      if (isSignInStuck) {
        // Android can not close a socket which is still connecting: close it if it opens later
        const hung = (sipSockets(ctx.sip.phone) as WebSocket[]).filter(
          ws => ws.readyState === 0,
        )
        ctx.authSIP.dispose()
        hung.forEach(ws => {
          ws.onopen = () => ws.close()
        })
      }
    }
    BackgroundTimer.clearInterval(deferredMoveTimer)
    if (isBackAfterDrop && ctx.auth.sipState === 'success') {
      // a call is up, so SIP was not restarted above; JsSIP would wait a random back-off and the
      // in-call connect waits for a PAL login: 6 s with no socket ends the call at UNHOLD (wifi E6)
      const phone = ctx.sip.phone
      const wsAtSwitch = phone?._ua?._transport?.socket?._ws
      // only towards wifi: wifi may be gone while its socket still says connected
      if (isNetworkSwitch && type === 'wifi' && hasUnconfirmedIncoming(phone)) {
        // the old network still lives ~30 s: keep the ringing call on it, move once it is settled
        console.log('SIP PN debug: network switch waits for the ringing call')
        ;[phone?._ua, phone?._vua].forEach(ua => {
          // the repeats below start with all tries
          const transport: any = ua?._transport
          if (transport) {
            transport.hungWatch = undefined
          }
        })
        deferredMoveTimer = BackgroundTimer.setInterval(() => {
          if (hasUnconfirmedIncoming(phone) && ctx.sip.phone === phone) {
            // the old socket died meanwhile: reconnect at once, no back-off
            if (ctx.auth.hasInternetConnected) {
              reconnectSip(phone, false, true)
            }
            return
          }
          BackgroundTimer.clearInterval(deferredMoveTimer)
          if (ctx.sip.phone !== phone || ctx.auth.sipState !== 'success') {
            return
          }
          if (!ctx.call.calls.length && !phone?.getSessionCount()) {
            ctx.auth.sipState = 'stopped'
            ctx.authSIP.auth()
            return
          }
          // the old socket already died and JsSIP reconnected on the new network: nothing to move
          if (phone?._ua?._transport?.socket?._ws !== wsAtSwitch) {
            return
          }
          reconnectSip(phone, true)
        }, 1000)
      } else {
        reconnectSip(phone, isNetworkSwitch, false, deadSockets)
      }
    }
    ctx.authPBX.auth()
    ctx.authSIP.auth()
    ctx.authUC.auth()
  })

  if (isWeb) {
    if (!isEmbed) {
      webPromptPermission()
    }
    // with ios when wakekup app, currentState will be 'unknown' first then 'active'
    // https://github.com/facebook/react-native-website/issues/273
  } else if (
    (AppState.currentState === 'active' ||
      AppState.currentState === 'unknown') &&
    !hasCallOrWakeFromPN
  ) {
    if (!(await isFirstRunFromLocalStorage())) {
      // TODO: app will hang up if use await here
      permForCall(true)
      saveFirstRunToLocalStorage()
    }
  }

  setupCallKeepEvents()

  await ctx.account.loadAccountsFromLocalStorage()

  const clearConnectionReaction = reaction(
    () => getConnectionStatus(),
    status => {
      // should not display error message UC connection failure in incoming call
      if (
        status.isFailure &&
        status.message &&
        status.serviceConnectingOrFailure === 'UC'
      ) {
        BrekekeUtils.updateConnectionStatus('', false)
        return
      }
      BrekekeUtils.updateConnectionStatus(status.message, status.isFailure)
    },
    { fireImmediately: true },
  )
  void clearConnectionReaction

  const clearGetHoldLoadingReaction = reaction(
    () => ctx.call.isAnyHoldLoading,
    isAnyHoldLoading => {
      BrekekeUtils.updateAnyHoldLoading(isAnyHoldLoading)
    },
    { fireImmediately: true },
  )
  void clearGetHoldLoadingReaction

  const onAuthUpdate = debounce(() => {
    ctx.nav.goToPageIndex()
    ctx.chat.clearStore()
    ctx.contact.clearStore()
    ctx.user.clearStore()
    if (ctx.auth.signedInId) {
      ctx.auth.resetFailureState()
      ctx.authPBX.auth()
      ctx.authSIP.auth()
      ctx.authUC.auth()
    } else {
      ctx.authPBX.dispose()
      ctx.authSIP.dispose()
      ctx.authUC.dispose()
    }
  }, 17)
  // native refuses a call pn of another account while a call is alive, and needs the
  // signed in account to tell them apart. watch the account record rather than the
  // sign in event: Settings > Current Account saves in place and re-signs-in only
  // after a delay, and a stale copy here refuses a call that should ring
  const clearSignedInAccountReaction = reaction(
    () => {
      const ca = ctx.auth.getCurrentAccount()
      return [
        ca?.pbxUsername || '',
        ca?.pbxTenant || '',
        ca?.pbxHostname || '',
        ca?.pbxPort || '',
      ].join('\t')
    },
    v => {
      const [u, t, h, p] = v.split('\t')
      BrekekeUtils.setSignedInAccount(u, t, h, p)
    },
    { fireImmediately: true },
  )
  void clearSignedInAccountReaction
  const clearReaction = reaction(() => ctx.auth.signedInId, onAuthUpdate)
  // a PN tap can sign in before this reaction exists: onNotification awaits initApp
  // but the alreadyInitApp guard returns without awaiting the in-flight init. mobx
  // never fires a reaction for a change that predates it, so without this catch-up
  // goToPageIndex and authPBX/SIP/UC.auth are skipped and the app is stuck signed in
  // on PageAccountSignIn with SIGN IN doing nothing
  if (ctx.auth.signedInId) {
    onAuthUpdate()
  }
  void clearReaction
  if (await ctx.auth.handleUrlParams()) {
    console.log('App navigated by url params')
    // already navigated
  } else if (
    // only auto sign in if app active mean user open app intentionally
    // other cases like wakeup via push we should not auto sign in
    !isWeb &&
    AppState.currentState === 'active' &&
    !hasCallOrWakeFromPN
  ) {
    await autoLogin()
  } else {
    ctx.nav.goToPageIndex()
  }

  if (AppState.currentState === 'active') {
    ctx.pnToken.syncForAllAccounts()
    void ctx.auth.processPendingCustomPageEvents()
  }
}

let alreadyInitApp = false
PushNotification.register(async () => {
  if (alreadyInitApp) {
    return
  }
  alreadyInitApp = true
  if (isWeb) {
    await waitOpenInBrowserChoice()
  }
  await initApp().catch(console.error)
  await waitTimeout(100)
  runInAction(() => {
    ctx.account.appInitDone = true
  })
})

const css = StyleSheet.create({
  App_Inner: {
    flex: 1,
  },
  App_ConnectionStatus: {
    backgroundColor: v.colors.warning,
  },
  App_ConnectionStatus__failure: {
    backgroundColor: v.colors.danger,
  },
  App_ConnectionStatusInner: {
    paddingHorizontal: 5,
    paddingTop: 4,
    paddingBottom: 5,
  },
  App_ConnectionStatusIncreaseTouchSize: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 30,
  },
  LoadingFullscreen: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#74bf53', // old color from design, not g.colors.primary
    alignItems: 'center',
    justifyContent: 'center',
  },
})

export const App = observer(() => {
  useEffect(() => {
    if (isIos) {
      BootSplash.hide()
    }
  }, [])

  const {
    signedInId,
    message: connMessage,
    isFailure,
    onPress: onPressConnMessage,
  } = getConnectionStatus()

  return (
    <RootView>
      <AudioPlayer />
      <RnStatusBar />
      {!!signedInId && !!connMessage && (
        <AnimatedSize
          style={[
            css.App_ConnectionStatus,
            isFailure && css.App_ConnectionStatus__failure,
          ]}
        >
          <RnTouchableOpacity
            style={css.App_ConnectionStatusInner}
            onPress={onPressConnMessage}
          >
            <RnText small white>
              {connMessage}
            </RnText>
          </RnTouchableOpacity>
        </AnimatedSize>
      )}

      <CallNotify />
      <CallBar />
      <CallVideos />
      <CallVoices />
      <ChatGroupInvite />
      <UnreadChatNoti />
      <ToastRoot />
      <View style={css.App_Inner}>
        <RnStackerRoot />
        <RenderAllCalls />
        <View>
          {ctx.auth.listCustomPage.map(cp => (
            <PageCustomPageView key={cp.id} id={cp.id} />
          ))}
        </View>
        <RnPickerRoot />
        <PhonebookAddItem />
        <RnAlertRoot />
        {isFailure && (
          <RnTouchableOpacity
            style={css.App_ConnectionStatusIncreaseTouchSize}
            onPress={onPressConnMessage}
          />
        )}
      </View>
      {isIos && <KeyboardAvoidingView behavior='padding' />}

      {!ctx.account.appInitDone && (
        <View style={css.LoadingFullscreen}>
          <ActivityIndicator size='large' color='white' />
        </View>
      )}
      {(() => {
        const id = ctx.auth.getCurrentAccount()?.id || ctx.mfa.accountId
        return !!id && ctx.mfa.isShowing(id) && <Page2StepVerification />
      })()}
    </RootView>
  )
})

export default App
