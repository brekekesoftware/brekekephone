import { observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component, createRef } from 'react'
import type {
  NativeSyntheticEvent,
  TextInput,
  TextInputSelectionChangeEventData,
} from 'react-native'
import { StyleSheet, View } from 'react-native'
import { initialWindowMetrics } from 'react-native-safe-area-context'

import { mdiPhone, mdiPhoneForward } from '#/assets/icons'
import { CallKey, KeyPad } from '#/components/CallKeyPad'
import { ShowNumber } from '#/components/CallShowNumbers'
import { Layout } from '#/components/Layout'
import { setPageCallTransferDial } from '#/components/navigationConfig'
import { RnText } from '#/components/Rn'
import {
  askTransfer,
  transferMode,
  transferWithToast,
} from '#/pages/PageCallTransferChooseUser'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { themed } from '#/stores/themeStore'
import { isLarge } from '#/utils/largeFont'
import { maxScale } from '#/utils/largeFontRules'

// board transfer-dial: the keys sit 2.5rem above the SCREEN edge (frame with no home bar); the root
// already leaves out the home bar, so pull the keys down by it, keeping 6 pt above it (like callEndGap)
const homeInset = initialWindowMetrics?.insets.bottom ?? 0
export const dialBottomShift = (bottom: number) =>
  Math.max(40, bottom + 6) - bottom - 40

const getCss = themed(t =>
  StyleSheet.create({
    Keys: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 48,
    },
    KeyText: {
      marginTop: 6,
      textAlign: 'center',
      color: t.text2,
      fontSize: 13,
      fontWeight: '600',
    },
  }),
)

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
  transferAsk = () => {
    this.txt = this.txt.trim()
    if (this.txt) {
      askTransfer(this.txt, this.txt)
    }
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
    const twoKeys = transferMode.twoIcons
    const transfer = this.transferAsk
    const empty = !this.txt.trim()
    const who = this.txt.trim()
    const css = getCss()
    const keys = twoKeys && (
      <View style={css.Keys}>
        <View>
          <CallKey
            onPress={this.transferAttended}
            disabled={empty}
            path={mdiPhoneForward}
            accessibilityLabel={intl`Talk first, then transfer to ${who}`}
          />
          <RnText
            style={css.KeyText}
            maxFontSizeMultiplier={isLarge() ? maxScale.callButton : undefined}
          >
            {intl`Talk first`}
          </RnText>
        </View>
        <View>
          <CallKey
            onPress={this.transferBlind}
            disabled={empty}
            path={mdiPhone}
            accessibilityLabel={intl`Transfer now to ${who}`}
          />
          <RnText
            style={css.KeyText}
            maxFontSizeMultiplier={isLarge() ? maxScale.callButton : undefined}
          >
            {intl`Now`}
          </RnText>
        </View>
      </View>
    )
    return (
      <Layout
        onBack={ctx.nav.backToPageCallTransferChooseUser}
        backLabel={intl`Transfer to`}
        noTitle
        title={intl`Transfer`}
        // the keys and the transfer buttons stay on screen at every font size
        noScroll
        noBanner={isLarge()}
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
          keys || (
            <CallKey
              onPress={transfer}
              disabled={empty}
              path={mdiPhoneForward}
              accessibilityLabel={intl`Transfer to ${who}`}
            />
          )
        ) : (
          <KeyPad
            callDisabled={empty}
            callPath={mdiPhoneForward}
            callVoice={keys ? undefined : transfer}
            noDelete
            tight={isLarge()}
            onPressNumber={this.onPressNumber}
          />
        )}
        {!RnKeyboard.isKeyboardShowing && keys}
        <View
          style={{
            height: 25,
            marginBottom: RnKeyboard.isKeyboardShowing
              ? 0
              : dialBottomShift(homeInset),
          }}
        />
      </Layout>
    )
  }
}

setPageCallTransferDial(PageCallTransferDial)
