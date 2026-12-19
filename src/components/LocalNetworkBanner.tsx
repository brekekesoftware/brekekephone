// boards v04-denied and v04-ok (proposal v2.19 04): on the account page, Android 17 blocks a PBX
// on the local network: one banner says so with Allow; once allowed, one line says so.
// 'not-needed' (iOS, Android 16 or lower, target below 37, internet host) shows nothing.
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'

import { mdiCheck } from '#/assets/icons'
import { mdiLan } from '#/components/PermissionAsk'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import type { LocalNetworkState } from '#/utils/localNetwork'
import { checkLocalNetwork, requestLocalNetwork } from '#/utils/localNetwork'

const getCss = themed(t =>
  StyleSheet.create({
    // same card as ConnectionBanner (design .banner.top)
    Outer: { paddingHorizontal: 16, paddingBottom: 12 },
    Banner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      padding: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 20, color: t.warn },
    Text: { flex: 1, minWidth: 0 },
    Title: { color: t.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    Sub: { color: t.text3, fontSize: 14, lineHeight: 20 },
    Allow: { padding: 8, marginVertical: -8 },
    AllowText: { color: t.action, fontSize: 14, fontWeight: '600' },
    // design .help.pad with a check icon
    Ok: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 8,
      marginHorizontal: 16,
      paddingHorizontal: 12,
    },
    OkIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 14, color: t.text3 },
    OkText: { flex: 1, color: t.text3, fontSize: 12, lineHeight: 18 },
  }),
)

// state of the saved account's host; checked again when the user comes back from Settings.
// allowedHere: it was denied while this page was open and is allowed now (board v04-ok)
export const useLocalNetwork = (host?: string | null) => {
  const [state, setState] = useState<LocalNetworkState>('not-needed')
  const [allowedHere, setAllowedHere] = useState(false)
  const check = useCallback(async () => {
    const s = await checkLocalNetwork(host)
    setState(prev => {
      if (prev === 'denied' && s === 'allowed') {
        setAllowedHere(true)
      }
      return s
    })
  }, [host])
  useEffect(() => {
    void check()
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        void check()
      }
    })
    return () => sub.remove()
  }, [check])
  const allow = useCallback(async () => {
    await requestLocalNetwork()
    await check()
  }, [check])
  return { state, allowedHere, allow }
}

export const LocalNetworkBanner: FC<{ onAllow(): void }> = ({ onAllow }) => {
  const css = getCss()
  return (
    <View style={css.Outer}>
      <View style={css.Banner}>
        <RnIcon
          path={mdiLan}
          size={20}
          color={css.Icon.color}
          style={css.Icon}
        />
        <View style={css.Text}>
          <RnText
            style={css.Title}
          >{intl`Local network is not allowed`}</RnText>
          <RnText style={css.Sub}>
            {intl`The app cannot reach a PBX on the office network.`}
          </RnText>
        </View>
        <RnTouchableOpacity onPress={onAllow} style={css.Allow}>
          <RnText style={css.AllowText}>{intl`Allow`}</RnText>
        </RnTouchableOpacity>
      </View>
    </View>
  )
}

// 'Connected.' only when the PBX really answers; before that the line says allowed only
export const LocalNetworkOk: FC<{ accountId?: string }> = observer(
  ({ accountId }) => {
    const css = getCss()
    return (
      <View style={css.Ok}>
        <RnIcon
          path={mdiCheck}
          size={14}
          color={css.OkIcon.color}
          style={css.OkIcon}
        />
        <RnText style={css.OkText}>
          {!!accountId &&
          ctx.auth.signedInId === accountId &&
          ctx.auth.pbxState === 'success'
            ? intl`Local network allowed. Connected.`
            : intl`Local network allowed.`}
        </RnText>
      </View>
    )
  },
)
