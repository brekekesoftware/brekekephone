import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect, useState } from 'react'
import type { LayoutChangeEvent } from 'react-native'
import { StyleSheet, View } from 'react-native'

import { mdiCloudOffOutline, mdiLock } from '#/assets/icons'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import type { getConnectionStatus } from '#/utils/getConnectionStatus'

const css = StyleSheet.create({
  Outer: { paddingHorizontal: 16, paddingBottom: 12 },
  Text: { flex: 1, minWidth: 0 },
  Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  Icon__top: { alignSelf: 'flex-start' },
  Retry: { padding: 8 },
})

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
}> = ({ status, onLayout, noRetry }) => {
  const tcss = getThemeCss()
  const offline = status.isOffline || status.isRetrying
  const onRetry = noRetry
    ? undefined
    : status.isRetrying
      ? ctx.auth.retryNow
      : status.onPress
  const rejected = status.isRejected
  return (
    <View style={css.Outer} onLayout={onLayout}>
      <View style={tcss.Banner}>
        <RnIcon
          path={rejected ? mdiLock : mdiCloudOffOutline}
          size={20}
          color={tcss.Icon.color}
          style={[css.Icon, rejected && css.Icon__top]}
        />
        <View style={css.Text}>
          <RnText style={tcss.Title}>
            {offline
              ? intl`Offline: calls can't come in.`
              : rejected
                ? intl`Sign-in refused`
                : status.message}
          </RnText>
          {offline && <RetryIn style={tcss.Sub} />}
          {rejected && (
            <RnText style={tcss.Sub}>
              {intl`Check the server, user and password with your administrator. The app does not try again on its own: repeated tries can block this phone.`}
            </RnText>
          )}
        </View>
        {onRetry && (
          <RnTouchableOpacity onPress={onRetry} style={css.Retry}>
            <RnText style={tcss.Retry}>{intl`Retry`}</RnText>
          </RnTouchableOpacity>
        )}
      </View>
    </View>
  )
}
