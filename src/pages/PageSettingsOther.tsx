import { reaction } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'

import { Layout } from '#/components/Layout'
import { MyStatus } from '#/components/MyStatus'
import { SettingsRow } from '#/components/SettingsRow'
import { isIos, isWeb } from '#/config'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnPicker } from '#/stores/RnPicker'
import { defaultRingtone } from '#/utils/BrekekeUtils'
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
      const msg = intl`Cannot preview ringtone during a call`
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
      await handleUploadRingtone(this.state.ringtoneOptions, options => {
        this.setState({
          ringtoneOptions: options,
        })
      })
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

  getDropDown = () => {
    let d = [
      ...(ctx.auth.isConnFailure()
        ? [
            {
              label: intl`Reconnect to server`,
              onPress: ctx.auth.resetFailureStateIncludePbxOrUc,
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
        label: intl`Logout`,
        onPress: ctx.auth.signOut,
        danger: true,
      },
    ]
    if (!isWeb) {
      d = [
        {
          label: intl`Select local mp3 as ringtone`,
          onPress: this.onUploadRingtone,
        },
        ...d,
      ]
    }
    return d
  }

  stopPreview = () => this.setState({ preview: '' })

  render() {
    const ca = ctx.auth.getCurrentAccount()

    return (
      <Layout
        description={intl`Other settings for PBX/UC`}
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
                options: this.state.ringtoneOptions,
                selectedKey: this.state.ringtone,
                onSelect: (v: string) => this.onChangeRingtone(v, ca),
                onConfirm: (v: string) => this.onSaveRingtone(v, ca),
                onDismiss: this.stopPreview,
              })
            }
          />
        )}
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
