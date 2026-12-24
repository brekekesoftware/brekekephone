import { observer } from 'mobx-react'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiChevronRight } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isAndroid, isWeb } from '#/config'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { boxHeight, isStacked } from '#/utils/largeFont'
import { permForCall } from '#/utils/permissions'

// design (account-list): user · tenant and the server on one row, "In use" on the
// account that rings; tap another account to sign in with it
const getCss = themed(t =>
  StyleSheet.create({
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 56,
      paddingVertical: 8,
      paddingHorizontal: 16,
    },
    Text: { flex: 1, minWidth: 0 },
    Under: { alignItems: 'flex-start' },
    Name: {
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
      // measured: Android draws the name 1 pt higher than the board
      // (no top: 0 on iOS: an own top switches RnText's baseline shift off)
      ...(isAndroid ? { top: 0.8 } : null),
    },
    Server: { color: t.text3, fontSize: 14, lineHeight: 20 },
    InUse: { color: t.action, fontSize: 14, fontWeight: '600' },
    // a word button on the row's right (signed-out list: Sign in), 44 px tall
    // -4 each side: the 44 px tap area must not make the row taller than the design's 58 (was 60 on iPhone)
    Act: {
      minHeight: 44,
      marginVertical: -4,
      // the padding is tap room only: the word keeps the design's 12 to the chevron
      marginHorizontal: -4,
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    Add: {
      ...boxHeight(48),
      paddingHorizontal: 16,
      justifyContent: 'center',
      alignSelf: 'flex-start',
    },
    AddText: { color: t.action, fontSize: 16, fontWeight: '600' },
  }),
)

const server = (a: Account) =>
  `${a.pbxHostname}${a.pbxPort ? `:${a.pbxPort}` : ''}`

const open = async (a: Account) => {
  if (a.id === ctx.auth.signedInId) {
    ctx.nav.goToPageSettingsCurrentAccount()
    return
  }
  if (ctx.call.calls.length) {
    void ctx.call.showCannotSwitchAccountDuringCall({ inApp: true })
    return
  }
  if (!(await permForCall(a.pushNotificationEnabled))) {
    return
  }
  ctx.auth.signIn(a)
  if (!isWeb) {
    ctx.call.endCallKeepAllCalls()
  }
}

// one account row of the design's account-list; children sit before the chevron
export const AccountRow = observer(
  (p: { a: Account; onPress(): void; children?: ReactNode }) => {
    const css = getCss()
    return (
      <RnTouchableOpacity onPress={p.onPress} style={css.Row}>
        <View style={css.Text}>
          <RnText singleLine style={css.Name}>
            {[p.a.pbxUsername, p.a.pbxTenant].filter(Boolean).join(' · ')}
          </RnText>
          <RnText singleLine style={css.Server}>
            {server(p.a)}
          </RnText>
          {/* large font: under the server, so the name keeps the row's width */}
          {isStacked() && <View style={css.Under}>{p.children}</View>}
        </View>
        {!isStacked() && p.children}
        <RnIcon
          path={mdiChevronRight}
          color={ctx.theme.t.text3}
          size={20}
          style={css.Chevron}
        />
      </RnTouchableOpacity>
    )
  },
)

// the Sign in word on a signed-out row
export const AccountRowAct = observer(
  (p: { label: string; onPress(): void }) => {
    const css = getCss()
    return (
      <RnTouchableOpacity
        onPress={p.onPress}
        style={css.Act}
        accessibilityRole='button'
      >
        <RnText style={css.InUse}>{p.label}</RnText>
      </RnTouchableOpacity>
    )
  },
)

const add = async () => {
  if (!(await permForCall(true))) {
    return
  }
  ctx.nav.goToPageAccountCreate()
}

export const PageSettingsAccounts = observer(() => {
  const css = getCss()
  return (
    <Layout
      menu='settings'
      onBack={ctx.nav.goToPageSettings}
      backLabel={intl`Settings`}
      title={intl`Accounts`}
    >
      {ctx.account.accounts.map(a => (
        <AccountRow key={a.id} a={a} onPress={() => open(a)}>
          {a.id === ctx.auth.signedInId && (
            <RnText style={getCss().InUse}>{intl`In use`}</RnText>
          )}
        </AccountRow>
      ))}
      <RnTouchableOpacity onPress={add} style={css.Add}>
        <RnText style={css.AddText}>{intl`Add account`}</RnText>
      </RnTouchableOpacity>
    </Layout>
  )
})
