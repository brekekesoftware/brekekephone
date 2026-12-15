import { observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component, createRef } from 'react'
import type {
  NativeSyntheticEvent,
  TextInput,
  TextInputSelectionChangeEventData,
} from 'react-native'
import { View } from 'react-native'

import { mdiPhoneForward } from '#/assets/icons'
import { CallKey, KeyPad } from '#/components/CallKeyPad'
import { ShowNumber } from '#/components/CallShowNumbers'
import { Layout } from '#/components/Layout'
import { setPageCallTransferDial } from '#/components/navigationConfig'
import {
  transferMode,
  transferWithToast,
} from '#/pages/PageCallTransferChooseUser'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnKeyboard } from '#/stores/RnKeyboard'

@observer
export class PageCallTransferDial extends Component {
  prevId?: string
  componentDidMount() {
    this.componentDidUpdate()
  }
  componentDidUpdate = () => {
    if (this.prevId && this.prevId !== ctx.call.ongoingCallId) {
      ctx.nav.backToPageCallManage()
    }
    this.prevId = ctx.call.ongoingCallId
  }

  @observable accessor txt = ''
  txtRef = createRef<TextInput>()
  txtSelection = { start: 0, end: 0 }

  transferBlind = () => {
    this.txt = this.txt.trim()
    if (!this.txt) {
      RnAlert.error({
        message: intlDebug`No target`,
      })
      return
    }
    transferWithToast(this.txt, true)
  }
  transferAttended = () => {
    this.txt = this.txt.trim()
    if (!this.txt) {
      RnAlert.error({
        message: intlDebug`No target`,
      })
      return
    }
    transferWithToast(this.txt, false)
  }

  onPressNumber = (v: string) => {
    // TODO: create new component with PageCallDtmfKeypad
    // to avoid duplicated code
    const { end, start } = this.txtSelection
    let min = Math.min(start, end)
    const max = Math.max(start, end)
    const isDelete = v === ''
    if (isDelete) {
      if (start === end && start) {
        min = min - 1
      }
    }
    const t = this.txt
    this.txt = t.substring(0, min) + v + t.substring(max)
    const position = min + (isDelete ? 0 : 1)
    this.txtSelection.start = position
    this.txtSelection.end = position
  }

  render() {
    const talkFirst = transferMode.talkFirst
    const transfer = talkFirst ? this.transferAttended : this.transferBlind
    const empty = !this.txt.trim()
    return (
      <Layout
        onBack={ctx.nav.backToPageCallTransferChooseUser}
        backLabel={intl`Transfer to`}
        noTitle
        title={intl`Transfer`}
        segment={[
          {
            key: 'talkFirst',
            label: intl`Talk first`,
            active: talkFirst,
            onPress: () => (transferMode.talkFirst = true),
          },
          {
            key: 'sendNow',
            label: intl`Send now`,
            active: !talkFirst,
            onPress: () => (transferMode.talkFirst = false),
          },
        ]}
        segmentHint={
          talkFirst
            ? intl`You talk to them first. The caller waits on hold.`
            : intl`Their phone rings with the caller. You leave the call.`
        }
        noScroll
      >
        <View style={{ flex: 1 }} />
        <ShowNumber
          onDelete={() => this.onPressNumber('')}
          style={{ paddingHorizontal: 56 }}
          refInput={this.txtRef}
          selectionChange={(
            e: NativeSyntheticEvent<TextInputSelectionChangeEventData>,
          ) => {
            Object.assign(this.txtSelection, {
              start: e.nativeEvent.selection.end,
              end: e.nativeEvent.selection.end,
            })
          }}
          setTarget={(v: string) => {
            this.txt = v
          }}
          value={this.txt}
        />
        {RnKeyboard.isKeyboardShowing ? (
          <CallKey onPress={transfer} disabled={empty} path={mdiPhoneForward} />
        ) : (
          <KeyPad
            callDisabled={empty}
            callPath={mdiPhoneForward}
            callVoice={transfer}
            noDelete
            onPressNumber={this.onPressNumber}
          />
        )}
        <View style={{ height: 25 }} />
      </Layout>
    )
  }
}

setPageCallTransferDial(PageCallTransferDial)
