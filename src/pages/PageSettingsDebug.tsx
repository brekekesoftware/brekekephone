import { observer } from 'mobx-react'
import moment from 'moment'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiAlertCircle, mdiAlertCircleOutline } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import {
  SettingsRow,
  SettingsSection,
  SettingsSwitchRow,
} from '#/components/SettingsRow'
import { ActivityIndicator } from '#/components/Spinner'
import { buildStamp, currentVersion, isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { compareSemVer } from '#/stores/debugStore'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'

const openInNewPath =
  'M14,3V5H17.59L7.76,14.83L9.17,16.24L19,6.41V10H21V3M19,19H5V5H12V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V12H19V19Z'

// design settings-debug: the version lines under the store row, Check now at the right
const getCss = themed(t =>
  StyleSheet.create({
    // design .setlist .vers: 1rem under the store row, Check now level with the first line
    Ver: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: 16,
      marginHorizontal: 16,
    },
    VerTexts: { flex: 1 },
    VerText: { color: t.text3, fontSize: 12, lineHeight: 18 },
    VerNew: { color: t.text, fontWeight: '600' },
    VerLine: { flexDirection: 'row', alignItems: 'center' },
    // fixed size as StoreIcon: flex: 1 of RnIcon pushed the words to the middle
    Warn: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 16,
      width: 16,
      marginRight: 4,
      color: t.warn,
    },
    Check: { paddingLeft: 8 },
    CheckText: {
      color: t.action,
      fontSize: 14,
      lineHeight: 18,
      fontWeight: '600',
    },
    // RnIcon has flex: 1: without a fixed size it took half the row and cut the label
    StoreIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 22, width: 22 },
    Muted: { color: t.text3 },
    Banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 12,
      marginHorizontal: 16,
      padding: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    // RnIcon has flex: 1; a fixed size keeps it from taking half the banner
    BannerIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 20, width: 20 },
    BannerTexts: { flex: 1, minWidth: 0 },
    BannerTitle: {
      color: t.text,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    BannerDetail: { color: t.text3, fontSize: 12, lineHeight: 18 },
    BannerBtn: { padding: 8, color: t.action, fontSize: 14, fontWeight: '600' },
  }),
)

// design settings-debug-error: what failed and the error text stay on the page, with Try again
export const DebugFailureBanner = observer((p: { onDebugPage: boolean }) => {
  const f = ctx.debug.failure
  if (!f || f.onDebugPage !== p.onDebugPage) {
    return null
  }
  const css = getCss()
  return (
    <View style={css.Banner}>
      <RnIcon
        path={mdiAlertCircleOutline}
        size={20}
        color={css.Warn.color}
        style={css.BannerIcon}
      />
      <View style={css.BannerTexts}>
        <RnText style={css.BannerTitle}>{f.title}</RnText>
        <RnText style={css.BannerDetail}>{f.detail}</RnText>
      </View>
      <RnTouchableOpacity onPress={f.retry}>
        <RnText style={css.BannerBtn}>{intl`Try again`}</RnText>
      </RnTouchableOpacity>
    </View>
  )
})

@observer
export class PageSettingsDebug extends Component {
  // design settings-debug-clear-cache: the red button says what it clears
  clearAppCache = () =>
    RnAlert.prompt({
      title: intl`Clear app cache?`,
      message: intl`Avatars and images download again. You may need to sign in again on company pages.`,
      confirmText: intl`Clear cache`,
      danger: true,
      dismissText: intl`Cancel`,
      onConfirm: ctx.debug.clearAppCacheWithoutPrompt,
    })

  render() {
    const css = getCss()
    const isUpdateAvailable =
      !isWeb && compareSemVer(ctx.debug.remoteVersion, currentVersion) > 0
    const version = [
      intl`Current version: ${currentVersion}`,
      buildStamp ? buildStamp.replace('BUILDINFO ', 'Build ') : '',
    ]
      .filter(Boolean)
      .join(' · ')
    return (
      <Layout
        backLabel={intl`Accounts`}
        onBack={ctx.nav.backToPageAccountSignIn}
        title={intl`Debug`}
      >
        {!isWeb && (
          <>
            <DebugFailureBanner onDebugPage />
            <SettingsSection title={intl`Debug log`} />
            <SettingsSwitchRow
              plain
              label={intl`Capture all debug log`}
              on={ctx.debug.captureDebugLog}
              onChange={ctx.debug.toggleCaptureDebugLog}
            />
            <SettingsSwitchRow
              plain
              nested
              label={intl`Capture webview log`}
              sub={intl`Also capture messages from web pages`}
              on={ctx.debug.captureWebviewLog}
              onChange={ctx.debug.toggleCaptureWebviewLog}
              disabled={!ctx.debug.captureDebugLog}
            />
            <SettingsRow
              label={intl`Open debug log`}
              value={ctx.debug.getLogSizeStr()}
              onPress={ctx.nav.goToPageSettingsDebugFiles}
            />
            <SettingsSection title={intl`Cache`} />
            <SettingsRow
              label={intl`Clear app cache`}
              sub={intl`Avatars, images and web pages`}
              onPress={this.clearAppCache}
            />
            <SettingsSection title={intl`Update`} />
            <SettingsRow
              label={intl`Open ${ctx.global.productName} in the store`}
              onPress={ctx.debug.openInStore}
              right={
                <RnIcon
                  color={css.Muted.color}
                  path={openInNewPath}
                  size={22}
                  style={css.StoreIcon}
                />
              }
            />
            <View style={css.Ver}>
              <View style={css.VerTexts}>
                <RnText style={css.VerText}>{version}</RnText>
                {ctx.debug.isCheckingForUpdate ? (
                  <RnText style={css.VerText}>
                    {intl`Checking for update…`}
                  </RnText>
                ) : isUpdateAvailable ? (
                  <View style={css.VerLine}>
                    <RnIcon
                      path={mdiAlertCircle}
                      size={16}
                      color={css.Warn.color}
                      style={css.Warn}
                    />
                    <RnText style={[css.VerText, css.VerNew]}>
                      {intl`Version ${ctx.debug.remoteVersion} is available`}
                    </RnText>
                  </View>
                ) : !ctx.debug.remoteVersionLastCheck ? null : (
                  <RnText style={css.VerText}>
                    {intl`Up to date, checked ${moment(
                      ctx.debug.remoteVersionLastCheck,
                    ).fromNow()}`}
                  </RnText>
                )}
              </View>
              {ctx.debug.isCheckingForUpdate ? (
                <View style={css.Check}>
                  <ActivityIndicator size='small' color={css.Muted.color} />
                </View>
              ) : (
                <RnTouchableOpacity
                  onPress={ctx.debug.checkForUpdate}
                  style={css.Check}
                  hitSlop={{ top: 13, bottom: 13, left: 4, right: 16 }}
                >
                  <RnText style={css.CheckText}>{intl`Check now`}</RnText>
                </RnTouchableOpacity>
              )}
            </View>
          </>
        )}
        {isWeb && (
          <>
            <View style={css.Ver}>
              <RnText style={css.VerText}>{version}</RnText>
            </View>
            <RnText normal warning small style={css.Ver}>
              {intl`You are running an in-browser version of ${ctx.global.productName}`}
            </RnText>
          </>
        )}
      </Layout>
    )
  }
}
