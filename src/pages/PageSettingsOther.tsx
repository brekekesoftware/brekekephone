import { reaction } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet } from 'react-native'

import { mdiPlus } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { MyStatus } from '#/components/MyStatus'
import { RnText } from '#/components/Rn'
import { SettingsRow, SettingsSwitchRow } from '#/components/SettingsRow'
import { isIos, isWeb } from '#/config'
import {
  setTwoTransferIcons,
  transferMode,
} from '#/pages/PageCallTransferChooseUser'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { defaultRingtone } from '#/utils/BrekekeUtils'
import { getConnectionStatus } from '#/utils/getConnectionStatus'
import type { RingtoneOption } from '#/utils/getRingtoneOptions'
import {
  getCurrentRingtone,
  getRingtoneOptions,
  handleRingtoneOptionsInSetting,
} from '#/utils/getRingtoneOptions'
import PreviewRingtone from '#/utils/PreviewRingtone'
import {
  handleUploadRingtone,
  saveRingtoneSelection,
  validateRingtone,
} from '#/utils/ringtonePicker'
import { SyncRingtoneOnForeground } from '#/utils/SyncRingtoneOnForeground'

const addMp3Key = '__add_mp3__'
const getCss = themed(t =>
  StyleSheet.create({
    Help: {
      marginTop: 8,
      // design .setlist > .help: on the cards' edge, no inner padding
      marginHorizontal: 16,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
  }),
)

@observer
export class PageSettingsOther extends Component {
  state = {
    ringtoneOptions: [] as RingtoneOption[],
    ringtone: defaultRingtone,
    preview: '',
  }

  disposeCallReaction = reaction(
    () => ctx.call.calls.length,
    (n, prev) => n > prev && RnPicker.dismiss(),
  )

  async componentDidMount() {
    try {
      this.initData()
    } catch (err) {
      console.error('PageSettingsOther componentDidMount:', err)
    }
  }

  componentWillUnmount(): void {
    this.disposeCallReaction()
    RnPicker.dismiss()
  }

  initData = async () => {
    let ro: RingtoneOption[] = []
    let r = getCurrentRingtone()
    if (isIos) {
      const d = await handleRingtoneOptionsInSetting()
      if (d) {
        ro = d.ro
        r = d.r
      }
    } else {
      ro = await getRingtoneOptions()
    }

    this.setState({
      ringtoneOptions: ro,
      ringtone: r,
    })
  }

  onChangeRingtone = async (value: string, ca?: Account) => {
    this.stopPreview()
    const hasCall =
      Object.keys(ctx.call.callkeepMap).length ||
      ctx.sip.phone?.getSessionCount() ||
      ctx.call.calls.length

    if (hasCall) {
      const msg = intl`Can't play a ringtone during a call`
      if (ctx.toast.items.find(v => v.msg === msg) == null) {
        ctx.toast.warning(msg, 2000)
      }
      return
    }
    const r = await validateRingtone(value, ca)
    this.setState({ preview: r })
  }

  onSaveRingtone = async (value: string, ca?: Account) => {
    await saveRingtoneSelection(
      value,
      () => this.setState({ ringtone: value }),
      ca,
    )
  }

  onUploadRingtone = async () => {
    try {
      await handleUploadRingtone(
        this.state.ringtoneOptions,
        (options, added) => {
          this.setState({
            ringtoneOptions: options,
          })
          const add = RnPicker.currentRnPicker?.options.find(
            o => o.key === addMp3Key,
          )
          RnPicker.update({
            options: add ? [...options, add] : options,
            ...(added ? { selectedKey: added } : {}),
          })
        },
      )
    } catch (err) {
      console.error('PageSettingOther onUploadRingtone:', err)
    }
  }

  onSyncRingtone = ({ ro, r }: { ro: RingtoneOption[]; r: string }) => {
    this.setState({
      ringtoneOptions: ro,
      ringtone: r || defaultRingtone,
    })
  }

  // design app-menu: Reconnect to server shows while offline, also between two tries
  // (the banner's offline look), not only after a hard failure
  getDropDown = () => {
    const st = getConnectionStatus()
    return [
      ...(st.isFailure || st.isRetrying
        ? [
            {
              label: intl`Reconnect to server`,
              onPress: st.isRetrying
                ? ctx.auth.retryNow
                : ctx.auth.resetFailureStateIncludePbxOrUc,
            },
          ]
        : []),
      ...(!isWeb
        ? [
            {
              label: intl`Open debug log`,
              onPress: ctx.nav.goToPageSettingsDebugFiles,
            },
          ]
        : []),
      {
        label: intl`Sign out`,
        onPress: ctx.auth.signOut,
        danger: true,
        apart: true,
      },
    ]
  }

  stopPreview = () => this.setState({ preview: '' })

  render() {
    const ca = ctx.auth.getCurrentAccount()

    return (
      <Layout
        dropdown={this.getDropDown()}
        backLabel={intl`Settings`}
        menu='settings'
        onBack={ctx.nav.goToPageSettings}
        subMenu='other'
        title={intl`Other settings`}
      >
        {/* design: status is the My status row + sheet, like on Contacts */}
        {ca?.ucEnabled && <MyStatus />}
        {!isWeb && (
          <SettingsRow
            label={intl`Ringtone`}
            value={
              this.state.ringtoneOptions.find(
                o => o.key === this.state.ringtone,
              )?.label || this.state.ringtone
            }
            onPress={() =>
              RnPicker.open({
                title: intl`Ringtone`,
                options: [
                  ...this.state.ringtoneOptions,
                  // design: adding an mp3 is the last row of the list it changes
                  {
                    key: addMp3Key,
                    label: intl`Add an mp3 from files`,
                    icon: mdiPlus,
                  },
                ],
                selectedKey: this.state.ringtone,
                onSelect: async (v: string) => {
                  if (v === addMp3Key) {
                    this.stopPreview()
                    // board account-ringtone-error: the picker stays; a good file is a new ticked row
                    await this.onUploadRingtone()
                    return
                  }
                  await this.onChangeRingtone(v, ca)
                },
                onConfirm: (v: string) =>
                  v !== addMp3Key && this.onSaveRingtone(v, ca),
                onDismiss: this.stopPreview,
              })
            }
          />
        )}
        <SettingsSwitchRow
          label={intl`Show two transfer icons`}
          sub={intl`The old way: one icon for each kind`}
          on={transferMode.twoIcons}
          onChange={setTwoTransferIcons}
        />
        <RnText style={getCss().Help}>
          {intl`Off: one Transfer button that asks which kind.`}
        </RnText>
        {isIos && (
          <SyncRingtoneOnForeground onForeGround={this.onSyncRingtone} />
        )}
        {!isWeb && this.state.preview && (
          <PreviewRingtone
            source={this.state.preview}
            onFinished={this.stopPreview}
          />
        )}
      </Layout>
    )
  }
}
