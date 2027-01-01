import { uniq } from 'lodash'
import { observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component, createRef } from 'react'
import type {
  NativeSyntheticEvent,
  TextInput,
  TextInputSelectionChangeEventData,
} from 'react-native'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'

import { mdiBackspace } from '#/assets/icons'
import { CallKey, KeyPad } from '#/components/CallKeyPad'
import { ShowNumber } from '#/components/CallShowNumbers'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { themed } from '#/stores/themeStore'
import { timerStore } from '#/stores/timerStore'
import { formatDuration } from '#/utils/formatDuration'
import { getConnectionStatus } from '#/utils/getConnectionStatus'
import { isLarge } from '#/utils/largeFont'

const css = StyleSheet.create({
  Spacer: { flex: 1 },
  Number: {
    fontSize: 30,
    lineHeight: 36,
    height: 64,
    // measured on the iPhone: the typed number sat 3.3 above the board's
    paddingTop: Platform.OS === 'ios' ? 17.3 : 14,
    paddingBottom: Platform.OS === 'ios' ? 10.7 : 14,
    paddingHorizontal: 56,
    letterSpacing: 1.5,
  },
  NumberRow: { marginBottom: 8 },
  Delete: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 8,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ParkedScroll: { flexGrow: 0, flexShrink: 1 },
  ParkedText: { flex: 1, minWidth: 0 },
  // large font: 'Pick up' goes under the name
  Pick__large: { marginTop: 2 },
  Bottom: { height: 25 },
  BottomKb: { height: 16 },
})

const getThemeCss = themed(t =>
  StyleSheet.create({
    Top: {
      paddingHorizontal: 16,
      paddingBottom: 8,
      gap: 8,
      borderBottomWidth: t.topRule ? 1 : 0,
      borderBottomColor: t.line,
    },
    Parked: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Slot: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: t.accentWeak,
      alignItems: 'center',
      justifyContent: 'center',
    },
    SlotText: { color: t.action, fontSize: 16, fontWeight: '700' },
    ParkedName: {
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
    },
    ParkedSub: { color: t.text3, fontSize: 14, lineHeight: 20 },
    Pick: { color: t.action, fontSize: 16, fontWeight: '600' },
    DeleteIcon: { color: t.text2 },
  }),
)

@observer
export class PageCallKeypad extends Component {
  @observable accessor txt = ''
  txtRef = createRef<TextInput>()
  txtSelection = { start: 0, end: 0 }

  callVoice = async () => {
    this.txt = this.txt.trim()
    if (!this.txt) {
      RnAlert.error({
        message: intlDebug`No target to call`,
      })
      return
    }
    if (await ctx.call.startCall(this.txt)) {
      // clear text after call
      this.txt = ''
      this.txtSelection = { start: 0, end: 0 }
    }
  }
  onPressNumber = (v: string) => {
    const { end, start } = this.txtSelection
    let min = Math.min(start, end)
    const max = Math.max(start, end)
    const isDelete = v === ''
    if (isDelete) {
      if (start === end && start) {
        min = min - 1
      }
    }
    // update text to trigger render
    const t = this.txt
    this.txt = t.substring(0, min) + v + t.substring(max)
    //
    const p = min + (isDelete ? 0 : 1)
    this.txtSelection.start = p
    this.txtSelection.end = p
  }

  hasParked = () =>
    !!ctx.auth
      .getCurrentAccount()
      ?.parks?.some(park => ctx.call.parkNumbers[park])

  renderParked = () => {
    const ca = ctx.auth.getCurrentAccount()
    const parks = ca?.parks || []
    const parked = uniq(parks)
      .map((park, i) => ({
        park,
        slot: i + 1,
        name: ca?.parkNames?.[parks.indexOf(park)] || '',
        since: ctx.call.parkNumbers[park],
      }))
      .filter(p => p.since)
    const conn = getConnectionStatus()
    const tcss = getThemeCss()
    if (!parked.length || conn.isOffline || conn.isRetrying) {
      return <View style={tcss.Top} />
    }
    return (
      <View style={tcss.Top}>
        {parked.map(p => (
          <RnTouchableOpacity
            key={p.park}
            onPress={() => ctx.call.startParkPickupCall(p.park)}
            style={tcss.Parked}
          >
            <View style={tcss.Slot}>
              <RnText style={tcss.SlotText}>{p.slot}</RnText>
            </View>
            <View style={css.ParkedText}>
              <RnText singleLine style={tcss.ParkedName}>
                {ctx.call.parkCallers[p.park] || p.name || p.park}
              </RnText>
              <RnText singleLine style={tcss.ParkedSub}>
                {intl`Parked · ${formatDuration(timerStore.now - p.since)}`}
              </RnText>
              {isLarge() && (
                <RnText style={[tcss.Pick, css.Pick__large]}>
                  {intl`Pick up`}
                </RnText>
              )}
            </View>
            {!isLarge() && <RnText style={tcss.Pick}>{intl`Pick up`}</RnText>}
          </RnTouchableOpacity>
        ))}
      </View>
    )
  }

  render() {
    const tcss = getThemeCss()
    return (
      <Layout
        menu='keypad'
        noScroll
        bannerLow={!this.hasParked()}
        noTitle
        subMenu='keypad'
        title={intl`Keypad`}
      >
        {isLarge() ? (
          <ScrollView style={css.ParkedScroll}>
            {this.renderParked()}
          </ScrollView>
        ) : (
          this.renderParked()
        )}
        <View style={css.Spacer} />
        <View style={css.NumberRow}>
          <ShowNumber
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
            style={css.Number}
            value={this.txt}
          />
          {!!this.txt && (
            <RnTouchableOpacity
              onPress={() => this.onPressNumber('')}
              style={css.Delete}
            >
              <RnIcon
                path={mdiBackspace}
                color={tcss.DeleteIcon.color}
                size={28}
              />
            </RnTouchableOpacity>
          )}
        </View>
        {RnKeyboard.isKeyboardShowing ? (
          <CallKey onPress={this.callVoice} disabled={!this.txt.trim()} />
        ) : (
          <KeyPad
            callDisabled={!this.txt.trim()}
            callVoice={this.callVoice}
            noDelete
            onPressNumber={this.onPressNumber}
            // the keys stay whole: only the parked list above them gives way
            tight={isLarge() && this.hasParked()}
          />
        )}
        <View
          style={RnKeyboard.isKeyboardShowing ? css.BottomKb : css.Bottom}
        />
      </Layout>
    )
  }
}
