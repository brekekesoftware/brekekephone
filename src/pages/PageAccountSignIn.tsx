import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'

import { mdiChevronRight, mdiPhone } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { currentVersion, isWeb } from '#/config'
import { AccountRow, AccountRowAct } from '#/pages/PageSettingsAccounts'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { boxHeight } from '#/utils/largeFont'
import { permForCall } from '#/utils/permissions'

const getCss = themed(t =>
  StyleSheet.create({
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginLeft: 8 },
    Add: {
      ...boxHeight(48),
      paddingHorizontal: 16,
      justifyContent: 'center',
      alignSelf: 'flex-start',
      // Android measured the label too narrow right after a log out and broke
      // it as 'Add / account': the room is there before the text is measured
      minWidth: 168,
    },
    AddText: { color: t.action, fontSize: 16, fontWeight: '600' },
    Welcome: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    AppMark: {
      width: 80,
      height: 80,
      borderRadius: 20,
      marginBottom: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
    AppName: {
      paddingTop: 8,
      paddingBottom: 12,
      color: t.text,
      fontSize: 30,
      lineHeight: 36,
      fontWeight: 'bold',
    },
    Help: {
      maxWidth: 240,
      marginTop: 12,
      color: t.text3,
      fontSize: 16,
      textAlign: 'center',
      lineHeight: 24,
    },
    Page: { flex: 1, backgroundColor: t.bg },
    Acts: { paddingHorizontal: 16, paddingBottom: 16 },
    Primary: {
      ...boxHeight(48),
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    SetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      marginTop: 24,
      paddingLeft: 12,
      paddingRight: 10,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    SetLabel: { flex: 1, color: t.text, fontSize: 16, fontWeight: '500' },
    SetValue: { marginLeft: 8, color: t.text2, fontSize: 14 },
    Version: {
      alignSelf: 'center',
      // board .verline: 1rem above the screen edge
      paddingTop: 4,
      paddingBottom: 16,
      paddingHorizontal: 16,
      color: t.text3,
      fontSize: 12,
    },
    Muted: { color: t.text3 },
    Grow: { flexGrow: 1 },
  }),
)

const createAccount = async () => {
  if (!(await permForCall(true))) {
    return
  }
  ctx.nav.goToPageAccountCreate()
}

const signIn = async (a: Account) => {
  if (!(await permForCall(a.pushNotificationEnabled))) {
    return
  }
  ctx.auth.signIn(a)
  if (!isWeb) {
    // try to end callkeep if it's stuck
    ctx.call.endCallKeepAllCalls()
  }
}

const Welcome = observer(() => {
  const css = getCss()
  return (
    <>
      <View style={css.Welcome}>
        <View style={css.AppMark}>
          <RnIcon
            color={css.PrimaryText.color}
            path={mdiPhone}
            size={40}
            style={css.Icon}
          />
        </View>
        <RnText title style={css.AppName}>
          Brekeke Phone
        </RnText>
        <RnText style={css.Help}>
          {intl`Calls with your company phone system.`}
        </RnText>
      </View>
      <View style={css.Acts}>
        <RnTouchableOpacity onPress={createAccount} style={css.Primary}>
          <RnText style={css.PrimaryText}>{intl`Sign in`}</RnText>
        </RnTouchableOpacity>
        <RnTouchableOpacity
          onPress={ctx.intl.localeLoading ? undefined : ctx.intl.selectLocale}
          style={css.SetRow}
        >
          <RnText singleLine style={css.SetLabel}>
            {intl`Language`}
          </RnText>
          <RnText singleLine style={css.SetValue}>
            {ctx.intl.localeLoading ? ' ' : ctx.intl.getLocaleName()}
          </RnText>
          <RnIcon
            color={css.Muted.color}
            path={mdiChevronRight}
            size={24}
            style={css.Chevron}
          />
        </RnTouchableOpacity>
      </View>
    </>
  )
})

export const PageAccountSignIn = observer(() => {
  const css = getCss()
  const accounts = ctx.account.accounts.filter(a => a.id)
  const version = (
    <RnTouchableOpacity onPress={ctx.nav.goToPageSettingsDebug}>
      <RnText
        style={css.Version}
      >{`${ctx.global.productName} ${currentVersion}`}</RnText>
    </RnTouchableOpacity>
  )
  if (!accounts.length) {
    return (
      <View style={css.Page}>
        <Layout noScroll noTitle transparent>
          {/* design: no version line on the welcome page (Settings > Debug shows it) */}
          <Welcome />
        </Layout>
      </View>
    )
  }
  return (
    <Layout title={intl`Accounts`} toScreenEdge>
      {/* design account-list rows: the row opens the account (switches,
            Remove), the word on the right signs in */}
      {accounts.map(a => (
        <AccountRow
          key={a.id}
          a={a}
          onPress={() => ctx.nav.goToPageAccountUpdate({ id: a.id })}
        >
          <AccountRowAct label={intl`Sign in`} onPress={() => signIn(a)} />
        </AccountRow>
      ))}
      <RnTouchableOpacity onPress={createAccount} style={css.Add}>
        <RnText style={css.AddText}>{intl`Add account`}</RnText>
      </RnTouchableOpacity>
      {/* design account-signedout: the version line sits at the screen bottom */}
      <View style={css.Grow} />
      {version}
    </Layout>
  )
})
