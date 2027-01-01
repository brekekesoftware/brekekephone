import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect, useState } from 'react'
import type { LayoutChangeEvent } from 'react-native'
import { StyleSheet, View } from 'react-native'

import {
  mdiCellphone,
  mdiChat,
  mdiCloudOffOutline,
  mdiLock,
} from '#/assets/icons'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import type { getConnectionStatus } from '#/utils/getConnectionStatus'
import { isStacked } from '#/utils/largeFont'

const css = StyleSheet.create({
  Outer: { paddingHorizontal: 16, paddingBottom: 12 },
  Text: { flex: 1, minWidth: 0 },
  // large font: the words over the button, both over the card's full width
  Text__stacked: { alignSelf: 'stretch' },
  Banner__stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  Icon__top: { alignSelf: 'flex-start' },
  Retry: { padding: 8 },
  Conn: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -4 },
  // the -4 hugs a title (board app-connecting); an empty bar (Keypad tab) has none: room under the status bar
  Conn__bare: { marginTop: 8 },
})

const mdiLinkOff =
  'M17,7H13V8.9H17C18.71,8.9 20.1,10.29 20.1,12C20.1,13.43 19.12,14.63 17.79,15L19.25,16.44C20.88,15.61 22,13.95 22,12A5,5 0 0,0 17,7M16,11H13.81L15.81,13H16V11M2,4.27L5.11,7.38C3.29,8.12 2,9.91 2,12A5,5 0 0,0 7,17H11V15.1H7C5.29,15.1 3.9,13.71 3.9,12C3.9,10.41 5.11,9.1 6.66,8.93L8.73,11H8V13H10.73L13,15.27V17H14.73L18.74,21L20,19.74L3.27,3L2,4.27Z'

const getThemeCss = themed(t =>
  StyleSheet.create({
    Banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Icon: { color: t.warn },
    Title: { color: t.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    Sub: { color: t.text3, fontSize: 14, lineHeight: 20 },
    Retry: { color: t.action, fontSize: 14, fontWeight: '600' },
    Conn: { color: t.text3, fontSize: 14, lineHeight: 20 },
  }),
)

// "Trying again in 12 s", counted down each second from the backoff end
const RetryIn: FC<{ style: object }> = observer(({ style }) => {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const s = Math.ceil((ctx.auth.retryAt - now) / 1000)
  return (
    <RnText style={style}>
      {s > 0 ? intl`Trying again in ${s} s` : intl`Trying again soon`}
    </RnText>
  )
})

export const ConnectionBanner: FC<{
  status: ReturnType<typeof getConnectionStatus>
  onLayout(e: LayoutChangeEvent): void
  noRetry?: boolean
  bare?: boolean
}> = observer(({ status, onLayout, noRetry, bare }) => {
  const tcss = getThemeCss()
  const offline = status.isOffline || status.isRetrying
  const rejected = status.isRejected
  if (!status.isFailure && !offline) {
    return (
      <View style={css.Outer} onLayout={onLayout}>
        <View style={[css.Conn, bare && css.Conn__bare]}>
          <ActivityIndicator size={16} color={ctx.theme.t.action} />
          <RnText style={tcss.Conn}>{status.message}</RnText>
        </View>
      </View>
    )
  }
  const a = ctx.auth
  const expired = !offline && !rejected && a.pbxLoginRejected
  const another =
    !offline && !rejected && !expired
      ? a.showMsgPbxLoginFromAnotherPlace
        ? 'pbx'
        : a.ucMfaRejected
          ? 'ucRefused'
          : a.ucLoginFromAnotherPlace
            ? 'uc'
            : ''
      : ''
  const onRetry =
    noRetry || expired
      ? undefined
      : status.isRetrying
        ? ctx.auth.retryNow
        : status.onPress
  const icon = rejected
    ? mdiLock
    : expired
      ? mdiLinkOff
      : another === 'pbx'
        ? mdiCellphone
        : another
          ? mdiChat
          : mdiCloudOffOutline
  // the phone has internet: name the part that is down (PBX first, then SIP, then UC)
  // boards recents-pbx-off, recents-sip-off, recents-uc-off
  const title = offline
    ? a.hasInternetConnected === true
      ? status.serviceConnectingOrFailure === 'SIP'
        ? intl`Phone line not reached: calls can't come in.`
        : status.serviceConnectingOrFailure === 'UC'
          ? intl`Chat not reached: messages can't come in.`
          : intl`PBX not reached: calls can't come in.`
      : intl`Offline: calls can't come in.`
    : rejected
      ? intl`Sign-in refused`
      : expired
        ? intl`This link has expired`
        : another === 'pbx'
          ? intl`Signed in on another device`
          : another === 'ucRefused'
            ? intl`Chat sign-in refused`
            : another === 'uc'
              ? intl`Chat signed in on another device`
              : status.message
  const sub = rejected
    ? intl`Check the server, user and password with your administrator. The app does not try again on its own: repeated tries can block this phone.`
    : expired
      ? intl`Ask your administrator for a new link.`
      : another === 'pbx'
        ? intl`This phone is in use there, so its calls ring there.`
        : another === 'ucRefused'
          ? intl`Sign in again to use chat.`
          : another === 'uc'
            ? intl`Chat works there now, not on this phone.`
            : ''
  const retryLabel =
    another === 'ucRefused'
      ? intl`Sign in`
      : another
        ? intl`Sign in here`
        : intl`Retry`
  return (
    <View style={css.Outer} onLayout={onLayout}>
      <View style={[tcss.Banner, isStacked() && css.Banner__stacked]}>
        <RnIcon
          path={icon}
          size={20}
          color={tcss.Icon.color}
          style={[css.Icon, (rejected || expired) && css.Icon__top]}
        />
        <View style={isStacked() ? css.Text__stacked : css.Text}>
          <RnText style={tcss.Title}>{title}</RnText>
          {offline && <RetryIn style={tcss.Sub} />}
          {!!sub && <RnText style={tcss.Sub}>{sub}</RnText>}
        </View>
        {onRetry && (
          <RnTouchableOpacity onPress={onRetry} style={css.Retry}>
            <RnText style={tcss.Retry}>{retryLabel}</RnText>
          </RnTouchableOpacity>
        )}
      </View>
    </View>
  )
})

// board account-signin-failed: signed out because the sign-in broke on the way (accountStore
// signInBrokeId); same card as the refused banner, offline icon, no Retry (the form's Sign in is it)
export const SignInBrokeBanner: FC = observer(() => {
  const tcss = getThemeCss()
  return (
    <View style={css.Outer}>
      <View style={tcss.Banner}>
        <RnIcon
          path={mdiCloudOffOutline}
          size={20}
          color={tcss.Icon.color}
          style={[css.Icon, css.Icon__top]}
        />
        <View style={css.Text}>
          <RnText style={tcss.Title}>{intl`Sign-in did not finish`}</RnText>
          <RnText style={tcss.Sub}>
            {intl`The connection broke while signing in. Check the network, then tap Sign in again.`}
          </RnText>
        </View>
      </View>
    </View>
  )
})
