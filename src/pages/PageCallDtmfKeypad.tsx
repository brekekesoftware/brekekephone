import { observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component, createRef } from 'react'
import type {
  NativeSyntheticEvent,
  TextInput,
  TextInputSelectionChangeEventData,
} from 'react-native'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { initialWindowMetrics } from 'react-native-safe-area-context'

import { KeyPad } from '#/components/CallKeyPad'
import { ShowNumber } from '#/components/CallShowNumbers'
import { Layout } from '#/components/Layout'
import { RnText } from '#/components/RnText'
import { ctx } from '#/stores/ctx'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { Duration } from '#/stores/timerStore'
import { isLarge } from '#/utils/largeFont'

// board .endrow 2.5rem is from the screen edge; the root already leaves out the home bar, so only the
// rest is kept, at least 6 above it (like callEndGap), minus Layout's own 15 under the page
export const dtmfBottom = (bottom: number) =>
  Math.max(40, bottom + 6) - bottom - 15
// on Android the nav bar stands where the board has its 24 home bar: the page
// ends over it, so those 24 are taken off there
const homeInset =
  Platform.OS === 'ios' ? (initialWindowMetrics?.insets.bottom ?? 0) : 24

const css = StyleSheet.create({
  Head: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
  },
  HeadTimer: {
    marginLeft: 8,
  },
  // large font: the clock goes under the name (in one row Android measured the
  // wrapped name as one line and showed only its first word)
  HeadLarge: {
    flexDirection: 'column',
    paddingHorizontal: 20,
  },
  HeadNameLarge: {
    textAlign: 'center',
  },
  HeadTimerLarge: {
    marginLeft: 0,
  },
  // the name and clock are the only part that gives way: End stays on screen
  HeadScrollLarge: {
    flexGrow: 0,
    flexShrink: 1,
  },
  DigitsLarge: {
    lineHeight: 44,
  },
  Space: {
    flex: 1,
  },
  // design .dtmf: a 4rem line right over the keys, digits in its middle
  // (the multiline input was 138 px high with the digits at its top)
  Digits: {
    height: 64,
    // the keys sit 1rem under it (design .keys margin-top)
    // (Android draws the digits 2.3 higher in the line)
    marginBottom: Platform.OS === 'android' ? 7.7 : 10,
    paddingVertical: 0,
    lineHeight: 64,
    fontSize: 36,
    letterSpacing: 3.6,
    // Android centres without the last digit's spacing, the design keeps it
    // (15 is the line's own padding, left and right)
    paddingRight: Platform.OS === 'android' ? 15 + 3.6 : 15,
  },
  HeadName: {
    fontSize: 16,
    fontWeight: '600',
  },
  HeadTimerText: {
    fontSize: 16,
  },
  Bottom: {
    marginBottom: dtmfBottom(homeInset),
  },
})

@observer
export class PageCallDtmfKeypad extends Component {
  prevId?: string
  componentDidMount() {
    this.componentDidUpdate()
  }
  componentDidUpdate = () => {
    const oc = ctx.call.getOngoingCall()
    if (this.prevId && this.prevId !== oc?.id) {
      ctx.nav.backToPageCallManage()
    }
    this.prevId = oc?.id
  }

  @observable accessor txt = ''
  txtRef = createRef<TextInput>()
  txtSelection = { start: 0, end: 0 }

  sendKey = (key: string) => {
    const oc = ctx.call.getOngoingCall()
    const ca = ctx.auth.getCurrentAccount()
    if (!oc || !ca) {
      return
    }
    ctx.sip.sendDTMF({
      signal: key,
      sessionId: oc.id,
      tenant: oc.pbxTenant || ca.pbxTenant,
      talkerId: oc.pbxTalkerId || oc.partyNumber,
    })
  }

  render() {
    const oc = ctx.call.getOngoingCall()
    const t = ctx.theme.t
    const head = (
      <View style={[css.Head, isLarge() && css.HeadLarge]}>
        <RnText
          style={[
            css.HeadName,
            { color: t.text },
            isLarge() && css.HeadNameLarge,
          ]}
        >
          {oc?.getDisplayName()}
        </RnText>
        {!!oc?.answeredAt && (
          <Duration
            style={[
              css.HeadTimer,
              css.HeadTimerText,
              { color: t.text2 },
              isLarge() && css.HeadTimerLarge,
            ]}
          >
            {oc.answeredAt}
          </Duration>
        )}
      </View>
    )
    // large font: no banner over the keys (End would leave the screen); the call page shows it
    return (
      <Layout noTitle noScroll noBanner={isLarge()}>
        {isLarge() ? (
          <ScrollView style={css.HeadScrollLarge}>{head}</ScrollView>
        ) : (
          head
        )}
        <View style={css.Space} />
        {/* large font: the empty digit line would take the name's room */}
        {(!isLarge() || !!this.txt) && (
          <ShowNumber
            noKeyboard
            style={[css.Digits, isLarge() && css.DigitsLarge]}
            refInput={this.txtRef}
            selectionChange={
              RnKeyboard.isKeyboardShowing
                ? undefined
                : (
                    e: NativeSyntheticEvent<TextInputSelectionChangeEventData>,
                  ) => {
                    Object.assign(this.txtSelection, {
                      start: e.nativeEvent.selection.start,
                      end: e.nativeEvent.selection.end,
                    })
                  }
            }
            setTarget={(v: string) => {
              this.txt = v
            }}
            value={this.txt}
          />
        )}
        {!RnKeyboard.isKeyboardShowing && (
          <KeyPad
            onPressNumber={v => {
              // delete ('') has no DTMF tone
              if (v) {
                this.sendKey(v)
              }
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
            }}
            onHangup={oc?.hangupWithUnhold}
            onHide={ctx.nav.backToPageCallManage}
          />
        )}
        <View style={css.Bottom} />
      </Layout>
    )
  }
}
