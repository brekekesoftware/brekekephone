import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'

import { mdiChevronRight } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isWeb } from '#/config'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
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
    Name: { color: t.text, fontSize: 16, lineHeight: 22, fontWeight: '600' },
    Server: { color: t.text3, fontSize: 14, lineHeight: 20 },
    InUse: { color: t.action, fontSize: 14, fontWeight: '600' },
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    Add: {
      height: 48,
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
    void ctx.call.showCannotSwitchAccountDuringCall()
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
        <RnTouchableOpacity key={a.id} onPress={() => open(a)} style={css.Row}>
          <View style={css.Text}>
            <RnText singleLine style={css.Name}>
              {[a.pbxUsername, a.pbxTenant].filter(Boolean).join(' · ')}
            </RnText>
            <RnText singleLine style={css.Server}>
              {server(a)}
            </RnText>
          </View>
          {a.id === ctx.auth.signedInId && (
            <RnText style={css.InUse}>{intl`In use`}</RnText>
          )}
          <RnIcon
            path={mdiChevronRight}
            color={ctx.theme.t.text3}
            size={20}
            style={css.Chevron}
          />
        </RnTouchableOpacity>
      ))}
      <RnTouchableOpacity onPress={add} style={css.Add}>
        <RnText style={css.AddText}>{intl`Add account`}</RnText>
      </RnTouchableOpacity>
    </Layout>
  )
})
