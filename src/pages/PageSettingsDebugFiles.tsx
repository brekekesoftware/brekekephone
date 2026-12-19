import { filesize } from 'filesize'
import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet } from 'react-native'

import { mdiFileDocumentOutline } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { SettingsRow, SettingsSection } from '#/components/SettingsRow'
import { isWeb } from '#/config'
import { DebugFailureBanner } from '#/pages/PageSettingsDebug'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnStacker } from '#/stores/RnStacker'
import { themed } from '#/stores/themeStore'
import { logLabel } from '#/utils/logLabel'

// design settings-debug-files: Clear all is a red word under the files it deletes
const getCss = themed(t =>
  StyleSheet.create({
    Clear: {
      alignSelf: 'flex-start',
      minHeight: 48,
      // design .setlist > .text.danger: margin-top 0.5rem under the last row
      marginTop: 8,
      marginHorizontal: 16,
      justifyContent: 'center',
    },
    ClearText: { color: t.missed, fontSize: 16, fontWeight: '600' },
    // board settings-debug-files-empty: one grey line, so (0) does not look like it did not load
    None: {
      marginHorizontal: 32,
      marginTop: 4,
      color: t.text3,
      fontSize: 13,
      lineHeight: 18,
    },
  }),
)

@observer
export class PageSettingsDebugFiles extends Component {
  clearLogFiles = () =>
    RnAlert.prompt({
      title: intl`Clear all log files?`,
      message: '',
      confirmText: intl`Clear all log files`,
      danger: true,
      dismissText: intl`Cancel`,
      onConfirm: ctx.debug.clearLogFilesWithoutPrompt,
    })

  render() {
    const css = getCss()
    const logFiles = ctx.debug.logFiles
    const s = RnStacker.stacks
    const from = s[s.length - 2]?.name
    return (
      <Layout
        title={intl`Debug log`}
        backLabel={
          from === 'PageSettingsDebug'
            ? intl`Debug`
            : from === 'PageSettingsCurrentAccount'
              ? intl`Current account`
              : from === 'PageSettingsOther'
                ? intl`Other settings`
                : undefined
        }
        onBack={ctx.nav.backToPageAccountSignIn}
      >
        {!isWeb && <DebugFailureBanner onDebugPage={false} />}
        <SettingsSection title={intl`Log files (${logFiles.length})`} />
        {logFiles.map(file => (
          <SettingsRow
            key={file.path}
            icon={mdiFileDocumentOutline}
            label={logLabel(
              file.name,
              logFiles.map(f => f.name),
            )}
            value={`${filesize(file.size)}`}
            onPress={() => ctx.debug.openLogFile(file)}
          />
        ))}
        {!logFiles.length && (
          <RnText style={css.None}>{intl`No log files yet.`}</RnText>
        )}
        {!isWeb && logFiles.length > 0 && (
          <RnTouchableOpacity onPress={this.clearLogFiles} style={css.Clear}>
            <RnText style={css.ClearText}>{intl`Clear all log files`}</RnText>
          </RnTouchableOpacity>
        )}
      </Layout>
    )
  }
}
