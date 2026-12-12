import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiChevronRight, mdiWeb } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { getSettingSubMenus } from '#/components/navigationConfig'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'

const getCss = themed(t =>
  StyleSheet.create({
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      marginTop: 12,
      marginHorizontal: 16,
      paddingLeft: 12,
      paddingRight: 10,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Label: {
      flex: 1,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '500',
    },
    Value: { marginLeft: 8, color: t.text2, fontSize: 14 },
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginRight: 8 },
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginLeft: 8 },
    // design .sect: Wa Modern rules it like a day header
    Section: {
      marginHorizontal: t.dayRule ? 16 : 0,
      paddingTop: 16,
      paddingHorizontal: t.dayRule ? 0 : 16,
      borderBottomWidth: t.dayRule ? 1 : 0,
      borderColor: t.text,
      paddingBottom: 4,
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Muted: { color: t.text3 },
  }),
)

@observer
export class PageSettings extends Component {
  openCustomPage = (id: string) => {
    void ctx.auth.ensureCustomPageUrlBuilt(id)
    ctx.auth.activeCustomPageId = id
    ctx.nav.goToPageCustomPage({ id })
  }

  renderRow = (
    label: string,
    onPress: () => void,
    value?: string,
    icon?: string,
  ) => {
    const css = getCss()
    return (
      <RnTouchableOpacity key={label} onPress={onPress} style={css.Row}>
        {icon && (
          <RnIcon
            color={css.Muted.color}
            path={icon}
            size={24}
            style={css.Icon}
          />
        )}
        <RnText singleLine style={css.Label}>
          {label}
        </RnText>
        {!!value && (
          <RnText singleLine style={css.Value}>
            {value}
          </RnText>
        )}
        <RnIcon
          color={css.Muted.color}
          path={mdiChevronRight}
          size={24}
          style={css.Chevron}
        />
      </RnTouchableOpacity>
    )
  }

  render() {
    const css = getCss()
    const ca = ctx.auth.getCurrentAccount()
    const pages = [
      ...getSettingSubMenus(ctx.auth.listCustomPage, true),
      ...getSettingSubMenus(ctx.auth.listCustomPage, false),
    ]
    const aiState = ctx.ai.state
    return (
      <Layout menu='settings' subMenu='settings' title={intl`Settings`}>
        <View>
          {this.renderRow(
            intl`Accounts`,
            ctx.nav.goToPageSettingsAccounts,
            ca && `${ca.pbxUsername} · ${ca.pbxTenant}`,
          )}
          {this.renderRow(
            intl`Language`,
            ctx.intl.selectLocale,
            ctx.intl.getLocaleName(),
          )}
          {this.renderRow(
            intl`App style`,
            ctx.theme.selectTheme,
            ctx.theme.getThemeLabel(),
          )}
          {!isWeb &&
            this.renderRow(
              intl`AI on this phone`,
              ctx.nav.goToPageSettingsAi,
              aiState === 'ready'
                ? intl`Ready`
                : aiState === 'none'
                  ? intl`Not downloaded`
                  : aiState === 'failed'
                    ? intl`Download failed`
                    : intl`Downloading`,
            )}
          {(!isWeb || ca?.ucEnabled) &&
            this.renderRow(intl`Other settings`, ctx.nav.goToPageSettingsOther)}
          {!!pages.length && (
            <RnText subTitle style={css.Section}>
              {intl`From your company`}
            </RnText>
          )}
          {pages.map(p =>
            this.renderRow(
              p.label,
              () => this.openCustomPage(p.key),
              undefined,
              mdiWeb,
            ),
          )}
        </View>
      </Layout>
    )
  }
}
