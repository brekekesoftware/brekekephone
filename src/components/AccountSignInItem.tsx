import { observer } from 'mobx-react'
import type { FC } from 'react'
// import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { StyleSheet, View } from 'react-native'

import { mdiChevronRight } from '#/assets/icons'
import { Field } from '#/components/Field'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import { checkPermForCall, permForCall } from '#/utils/permissions'

const getThemeCss = themed(t =>
  StyleSheet.create({
    Card: {
      marginHorizontal: 16,
      marginTop: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
      overflow: 'hidden',
    },
    Head: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingVertical: 8,
      paddingLeft: 12,
      paddingRight: 10,
    },
    HeadText: { flex: 1, minWidth: 0 },
    Name: { color: t.text, fontSize: 16, fontWeight: '600' },
    Sub: { color: t.text3, fontSize: 14 },
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginLeft: 8 },
    Acts: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 },
    Remove: { height: 48, justifyContent: 'center', paddingHorizontal: 4 },
    RemoveText: { color: t.missed, fontSize: 16, fontWeight: '600' },
    Primary: {
      flex: 1,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
  }),
)

// Keep for optional PN-sync loading UI.
// const css = StyleSheet.create({
//   AccountSignInItem_Loading: {
//     ...StyleSheet.absoluteFillObject,
//     borderRadius: v.borderRadius,
//     backgroundColor: 'black',
//     opacity: 0.3,
//     alignItems: 'center',
//     justifyContent: 'center',
//   },
//   AccountSignInItem_BlockingLayer: {
//     ...StyleSheet.absoluteFillObject,
//     borderRadius: v.borderRadius,
//     backgroundColor: 'black',
//     opacity: 0.3,
//   },
// })

export const AccountSignInItem: FC<{
  id?: string
}> = observer(props => {
  if (!props.id) {
    return null
  }
  const a = ctx.account.accountsMap[props.id]
  if (!a) {
    return null
  }
  const isLoading = !!ctx.account.pnSyncLoadingMap[props.id]
  // Keep for optional PN-sync loading UI.
  // const isBlockedByOtherLoading =
  //   !isLoading && Object.values(ctx.account.pnSyncLoadingMap).some(Boolean)

  const onPressSignIn = async () => {
    if (!(await permForCall(a.pushNotificationEnabled))) {
      return
    }
    ctx.auth.signIn(a)
    if (!isWeb) {
      // try to end callkeep if it's stuck
      ctx.call.endCallKeepAllCalls()
    }
  }
  const onSwitchEnableNotification = async (e: boolean) => {
    console.log(
      `PN MFA debug: toggle user=${a.pbxUsername} next=${e} isLoading=${isLoading}`,
    )
    if (isLoading) {
      console.log(
        `PN MFA debug: toggle ignored user=${a.pbxUsername} reason=sync-loading`,
      )
      return
    }
    if (e && !(await checkPermForCall(true, true))) {
      return
    }
    // Block toggle when offline — sync would silently fail otherwise.
    if (ctx.auth.hasInternetConnected === false) {
      ctx.toast.internet()
      return
    }
    const needsMFA = e && !ctx.account.findDataSync(a)?.palParams?.device_token
    console.log(
      `PN MFA debug: toggle user=${a.pbxUsername} needsMFA=${needsMFA}`,
    )
    if (needsMFA) {
      ctx.account.pendingPnAccountId = a.id
      ctx.account.pendingPnEnabled = e
      ctx.pnToken.sync(a, { allowMfaPrompt: true, blockUi: true })
      return
    }
    ctx.account.upsertAccount(
      {
        id: a.id,
        pushNotificationEnabled: e,
      },
      { blockUi: true },
    )
  }
  const tcss = getThemeCss()
  return (
    <View style={tcss.Card}>
      <RnTouchableOpacity
        onPress={() => ctx.nav.goToPageAccountUpdate({ id: a.id })}
        style={tcss.Head}
      >
        <View style={tcss.HeadText}>
          <RnText singleLine style={tcss.Name}>
            {a.pbxUsername} · {a.pbxTenant}
          </RnText>
          <RnText singleLine style={tcss.Sub}>
            {a.pbxHostname}:{a.pbxPort}
          </RnText>
        </View>
        <RnIcon
          color={tcss.Sub.color}
          path={mdiChevronRight}
          size={24}
          style={tcss.Chevron}
        />
      </RnTouchableOpacity>
      <Field
        label={intl`PUSH NOTIFICATION`}
        loading={isLoading}
        onValueChange={(e: boolean) => onSwitchEnableNotification(e)}
        type='Switch'
        value={a.pushNotificationEnabled}
      />
      <Field
        label='UC'
        onValueChange={(e: boolean) =>
          ctx.account.upsertAccount({ id: a.id, ucEnabled: e })
        }
        type='Switch'
        value={a.ucEnabled}
      />
      <View style={tcss.Acts}>
        <RnTouchableOpacity
          onPress={() => {
            RnAlert.prompt({
              title: intl`Remove Account`,
              message: (
                <>
                  <View>
                    <RnText small>
                      {a.pbxUsername} - {a.pbxHostname}
                    </RnText>
                  </View>
                  <RnText>{intl`Do you want to remove this account?`}</RnText>
                </>
              ),
              onConfirm: () => ctx.account.removeAccount(a.id),
            })
          }}
          style={tcss.Remove}
        >
          <RnText style={tcss.RemoveText}>{intl`Remove`}</RnText>
        </RnTouchableOpacity>
        <RnTouchableOpacity onPress={onPressSignIn} style={tcss.Primary}>
          <RnText style={tcss.PrimaryText}>{intl`Sign in`}</RnText>
        </RnTouchableOpacity>
      </View>
      {/* Keep for optional PN-sync loading UI.
      {isLoading && (
        <View style={css.AccountSignInItem_Loading}>
          <ActivityIndicator size='small' color='white' />
        </View>
      )}
      {isBlockedByOtherLoading && (
        <View
          onStartShouldSetResponder={() => true}
          style={css.AccountSignInItem_BlockingLayer}
        />
      )} */}
    </View>
  )
})
