import { observer } from 'mobx-react'
import { useEffect } from 'react'
import { Dimensions, Platform, StyleSheet, View } from 'react-native'

import {
  mdiBackspace,
  mdiPhone,
  mdiPhoneForward,
  mdiPhoneHangup,
} from '#/assets/icons'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { v } from '#/components/variables'
import { isWeb } from '#/config'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { hideRight } from '#/utils/hideRight'
import { isLarge } from '#/utils/largeFont'
import { maxScale } from '#/utils/largeFontRules'

let deleteTimer: ReturnType<typeof setInterval> | undefined
const stopDelete = () => {
  clearInterval(deleteTimer)
  deleteTimer = undefined
}

const css = StyleSheet.create({
  KeyPad_NumberBtn: {
    width: '33.3%',
  },
  // design: Hide sits 2.5rem from the screen edge, not under the # key
  // (the row is 288 wide and centered: the offset depends on the screen width;
  //  a fixed -11 fit 390 only, on the iPhone 13 mini Hide sat 7 pt too far right)
  KeyPad_Hide: {
    position: 'absolute',
    right: isWeb ? -11 : hideRight(Dimensions.get('window').width),
    // the word's middle 1 under End's middle, as on the board (measured: 4 too low on both phones)
    top: -19,
    padding: 8,
  },
  KeyPad_Btn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    alignSelf: 'center',
    width: 288,
    marginTop: 24,
  },
  KeyPad_Btn__call_2: {
    backgroundColor: v.colors.primary,
    width: 50,
    height: 50,
    justifyContent: 'center',
    borderRadius: 25,
  },
  KeyPad_view: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: v.colors.primaryFn(0.5),
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 50,
    borderRadius: 50 / 2,
  },
})

const getThemeCss = themed(t =>
  StyleSheet.create({
    Row: {
      flexDirection: 'row',
      alignSelf: 'center',
      width: 288,
    },
    Key: {
      alignSelf: 'center',
      // large font: a bigger circle holds the digit and its letters at 1.3
      width: isLarge() ? 84 : 72,
      height: isLarge() ? 84 : 72,
      marginVertical: 8,
      borderRadius: 42,
      backgroundColor: t.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Key__tight: { marginVertical: 2 },
    KeyTxt: {
      // design: .key line-height 1, letters 0.125rem under the digit. The line is
      // written as the font's own (1.448 em) with the rest taken back as margin:
      // a line shorter than that sat 1.3 pt high on the iPhone
      fontSize: 30,
      lineHeight: 43.4,
      // measured on the iPhone 13 mini: it draws the digit 1.7 above the board's
      // large font: no pull-back, so the digit's line and its letters stay apart
      marginTop: isLarge() ? 0 : Platform.OS === 'ios' ? -6 : -6.7,
      marginBottom: isLarge() ? 0 : Platform.OS === 'ios' ? -7.4 : -6.7,
      fontWeight: '500',
      color: t.text,
    },
    KeyLetters: {
      fontSize: 12,
      // same: the board's 12 line at the top of a 16 box, 2 under the digit
      lineHeight: 17.4,
      height: isLarge() ? undefined : 18.7,
      // measured on the Samsung at 3x: its letters stood 1.3 further under the digit
      marginTop: isLarge() ? 0 : Platform.OS === 'android' ? -1.7 : -0.7,
      letterSpacing: 0.6,
      color: t.text3,
    },
    Call: {
      alignSelf: 'center',
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: 'hsl(145, 60%, 38%)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    Hangup: {
      backgroundColor: t.missed,
    },
    Hide: {
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
    },
  }),
)

const keys = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['*', '0', '#'],
]
const letters: { [k: string]: string } = {
  '2': 'ABC',
  '3': 'DEF',
  '4': 'GHI',
  '5': 'JKL',
  '6': 'MNO',
  '7': 'PQRS',
  '8': 'TUV',
  '9': 'WXYZ',
  '0': '+',
}

export const CallKey = observer(
  (p: {
    onPress(): void
    disabled?: boolean
    path?: string
    accessibilityLabel?: string
  }) => (
    <RnTouchableOpacity
      accessibilityLabel={p.accessibilityLabel || intl`Call`}
      disabled={p.disabled}
      onPress={p.onPress}
      style={[getThemeCss().Call, p.disabled && { opacity: 0.4 }]}
      loading
    >
      <RnIcon path={p.path || mdiPhone} color='white' size={32} />
    </RnTouchableOpacity>
  ),
)

export const KeyPad = observer(
  (p: {
    onPressNumber(k: string): void
    callDisabled?: boolean
    callPath?: string
    callVoice?(): void
    callVoiceForward?(): void
    noDelete?: boolean
    // large font: less room between the key rows, when other things need it
    tight?: boolean
    onHangup?(): void
    onHide?(): void
  }) => {
    const tcss = getThemeCss()
    // a hold that ends by leaving the page gets no onPressOut
    useEffect(() => stopDelete, [])
    return (
      <>
        {keys.map((row, i) => (
          <View key={i} style={tcss.Row}>
            {row.map(key => (
              <View key={key} style={css.KeyPad_NumberBtn}>
                <RnTouchableOpacity
                  onPress={() => p.onPressNumber(key)}
                  style={[tcss.Key, p.tight && tcss.Key__tight]}
                >
                  <RnText
                    style={tcss.KeyTxt}
                    maxFontSizeMultiplier={
                      isLarge() ? maxScale.keypad : undefined
                    }
                  >
                    {key}
                  </RnText>
                  <RnText
                    style={tcss.KeyLetters}
                    maxFontSizeMultiplier={
                      isLarge() ? maxScale.keypad : undefined
                    }
                  >
                    {/* large font: an empty text is measured uncapped, the digit then sat higher */}
                    {letters[key] || (isLarge() ? '\u00a0' : '')}
                  </RnText>
                </RnTouchableOpacity>
              </View>
            ))}
          </View>
        ))}
        <View style={css.KeyPad_Btn}>
          {/* empty slot like the design (no keyboard button): a tap on the number line opens the keyboard */}
          <View style={css.KeyPad_NumberBtn} />
          <View style={p.callVoiceForward ? css.KeyPad_view : undefined}>
            {p.callVoiceForward && (
              <RnTouchableOpacity
                onPress={p.callVoiceForward}
                style={[css.KeyPad_NumberBtn, css.KeyPad_Btn__call_2]}
              >
                <RnIcon path={mdiPhoneForward} />
              </RnTouchableOpacity>
            )}
            {p.callVoice && (
              <RnTouchableOpacity
                accessibilityLabel={intl`Call`}
                disabled={p.callDisabled}
                onPress={p.callVoice}
                style={[
                  !p.callVoiceForward
                    ? tcss.Call
                    : [css.KeyPad_NumberBtn, css.KeyPad_Btn__call_2],
                  p.callDisabled && { opacity: 0.4 },
                ]}
                loading
              >
                <RnIcon path={p.callPath || mdiPhone} color='white' size={32} />
              </RnTouchableOpacity>
            )}
            {p.onHangup && (
              <RnTouchableOpacity
                accessibilityLabel={intl`End call`}
                onPress={p.onHangup}
                style={[tcss.Call, tcss.Hangup]}
              >
                <RnIcon path={mdiPhoneHangup} color='white' size={32} />
              </RnTouchableOpacity>
            )}
          </View>
          {p.onHide ? (
            <View style={css.KeyPad_NumberBtn}>
              <RnTouchableOpacity onPress={p.onHide} style={css.KeyPad_Hide}>
                <RnText center style={tcss.Hide}>
                  {intl`Hide`}
                </RnText>
              </RnTouchableOpacity>
            </View>
          ) : p.noDelete ? (
            <View style={css.KeyPad_NumberBtn} />
          ) : (
            <RnTouchableOpacity
              onPress={() => p.onPressNumber('')}
              // like the iPhone keypad: hold delete to keep deleting
              onLongPress={() => {
                stopDelete()
                p.onPressNumber('')
                deleteTimer = setInterval(() => p.onPressNumber(''), 100)
              }}
              onPressOut={stopDelete}
              style={css.KeyPad_NumberBtn}
            >
              <RnIcon path={mdiBackspace} />
            </RnTouchableOpacity>
          )}
        </View>
      </>
    )
  },
)
