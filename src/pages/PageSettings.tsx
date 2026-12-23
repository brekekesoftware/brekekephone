import { observer } from 'mobx-react'
import { Component } from 'react'
import { View } from 'react-native'

import { mdiWeb } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { getSettingSubMenus } from '#/components/navigationConfig'
import { SettingsRow, SettingsSection } from '#/components/SettingsRow'
import { isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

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
  ) => (
    <SettingsRow
      key={label}
      label={label}
      onPress={onPress}
      value={value}
      icon={icon}
    />
  )

  render() {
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
            !!ctx.ai.uses().length &&
            this.renderRow(
              intl`AI on this phone`,
              ctx.nav.goToPageSettingsAi,
              aiState === 'ready'
                ? intl`Ready`
                : aiState === 'none'
                  ? intl`Not downloaded`
                  : aiState === 'failed'
                    ? ctx.ai.wait === 'space'
                      ? intl`Not enough space`
                      : intl`Download failed`
                    : // design ai-model-waiting: the row says why it waits
                      aiState === 'waiting' && ctx.ai.wait === 'call'
                      ? intl`Paused`
                      : aiState === 'waiting' && ctx.ai.wait === 'wifi'
                        ? intl`Waiting for Wi-Fi`
                        : aiState === 'waiting' && ctx.ai.wait === 'retry'
                          ? intl`Trying again soon`
                          : intl`Downloading`,
            )}
          {(!isWeb || ca?.ucEnabled) &&
            this.renderRow(intl`Other settings`, ctx.nav.goToPageSettingsOther)}
          {!!pages.length && (
            <SettingsSection title={intl`From your company`} />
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
