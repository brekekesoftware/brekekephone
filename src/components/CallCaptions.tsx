import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import {
  mdiArrowRight,
  mdiClosedCaption,
  mdiLock,
  mdiTranslate,
} from '#/assets/icons'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import type { Call } from '#/stores/Call'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { Duration } from '#/stores/timerStore'

// a fixed box: RnIcon has flex: 1, and with flexBasis 'auto' iOS layout makes that a 0 px box
//   (the icon then sat under its word on the iPhone); a number basis works on iOS and web
const box = (n: number) => ({
  flexGrow: 0,
  flexShrink: 0,
  flexBasis: n,
  width: n,
  height: n,
})
const getCss = themed(t =>
  StyleSheet.create({
    // design .ccbtn: a round grey pill under the call time
    Btn: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      height: 36,
      // board call-page: 12 over the chip plus the head's 4 gap
      marginTop: 16,
      paddingHorizontal: 14,
      borderRadius: 18,
      backgroundColor: t.surface,
    },
    BtnIcon: box(20),
    BtnText: { marginLeft: 6, color: t.text, fontSize: 14, fontWeight: '600' },
    Root: { flex: 1, alignSelf: 'stretch' },
    // design .mini: name and time in one line at the top
    Mini: {
      flexDirection: 'row',
      justifyContent: 'center',
      paddingTop: 16,
      // clear of the Back chevron and the chat button floating in the same row
      paddingHorizontal: 52,
    },
    MiniName: {
      flexShrink: 1,
      color: t.text,
      fontSize: 16,
      lineHeight: 24,
      fontWeight: '600',
    },
    MiniTime: { marginLeft: 8, color: t.text2, fontSize: 16, lineHeight: 24 },
    // design .caps: the card fills the room between the top line and the buttons
    Caps: {
      flex: 1,
      marginTop: 9,
      marginHorizontal: 16,
      // the buttons below bring their own room: 20 px in all, like the design (on the
      // Samsung they stand 8 px lower in their box than the sum says)
      marginBottom: Platform.OS === 'android' ? 2 : 10,
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      overflow: 'hidden',
    },
    Hd: { flexDirection: 'row', alignItems: 'center' },
    HdIcon: { ...box(20), marginRight: 8 },
    HdText: {
      flex: 1,
      color: t.text,
      fontSize: 16,
      lineHeight: 24,
      fontWeight: '700',
    },
    Hide: { color: t.action, fontSize: 14, fontWeight: '600' },
    Priv: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
    PrivIcon: { ...box(14), marginHorizontal: 3, marginRight: 11 },
    PrivText: { color: t.text3, fontSize: 12, lineHeight: 17 },
    Lang: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 8,
      marginLeft: 28,
      paddingVertical: 2,
      paddingHorizontal: 8,
      borderRadius: 12,
      backgroundColor: t.accentWeak,
    },
    LangIcon: { ...box(14), marginRight: 4 },
    LangArrow: { ...box(14), marginHorizontal: 4 },
    LangText: {
      color: t.action,
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
    },
    // older lines leave at the top edge, under the header
    Lines: {
      flex: 1,
      justifyContent: 'flex-end',
      marginTop: 8,
      overflow: 'hidden',
    },
    Line: { marginTop: 12 },
    Wait: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 12,
    },
    WaitDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: t.accent,
    },
    WaitText: { flexShrink: 1, color: t.text2, fontSize: 16, lineHeight: 22 },
    Who: { color: t.text3, fontSize: 12, lineHeight: 17, fontWeight: '600' },
    // design .cap p: 17 at 1.45
    Text: { color: t.text, fontSize: 17, lineHeight: 24.65 },
    TextYou: { color: t.text2 },
    Orig: { marginTop: 2, color: t.text3, fontSize: 13, lineHeight: 18 },
    // the line being heard now ends with a block cursor
    Cursor: {
      width: 8,
      height: 16,
      marginLeft: 4,
      borderRadius: 1,
      backgroundColor: t.action,
    },
  }),
)

export const CaptionsButton: FC<{ call: Call }> = observer(({ call }) => {
  const css = getCss()
  return (
    <RnTouchableOpacity
      accessibilityRole='button'
      onPress={() => ctx.ai.onCaptions(call.id)}
      style={css.Btn}
    >
      <RnIcon
        path={mdiClosedCaption}
        size={20}
        color={css.Hide.color}
        style={css.BtnIcon}
      />
      <RnText style={css.BtnText}>{intl`Captions`}</RnText>
    </RnTouchableOpacity>
  )
})

// the call page while captions are on: the head shrinks to one line, the words fill the card
export const CallCaptions: FC<{ call: Call }> = observer(({ call }) => {
  const css = getCss()
  const cc = ctx.ai.captions[call.id]
  // whole lines only (design ai-cc-live): when the words outgrow the card, the oldest line
  //   leaves; the top line keeps its 'Them' / 'You' label
  const [first, setFirst] = useState(-1)
  const [boxH, setBoxH] = useState(0)
  const [wordsH, setWordsH] = useState(0)
  const ids = cc?.lines.map((l, i) => l.n ?? i) ?? []
  const start = Math.max(0, ids.indexOf(first))
  // one line leaves per new size: the words' new height then runs this again
  useEffect(() => {
    if (boxH && wordsH > boxH + 1 && start + 1 < ids.length) {
      setFirst(ids[start + 1])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxH, wordsH])
  if (!cc) {
    return null
  }
  const shown = cc.lines.slice(start)
  return (
    <View style={css.Root}>
      <View style={css.Mini}>
        <RnText singleLine style={css.MiniName}>
          {call.getDisplayName()}
        </RnText>
        <Duration style={css.MiniTime}>{call.answeredAt}</Duration>
      </View>
      <View style={css.Caps}>
        <View style={css.Hd}>
          <RnIcon
            path={mdiClosedCaption}
            size={20}
            color={css.Hide.color}
            style={css.HdIcon}
          />
          <RnText style={css.HdText}>{intl`Captions`}</RnText>
          <RnTouchableOpacity onPress={() => ctx.ai.hideCaptions(call.id)}>
            <RnText style={css.Hide}>{intl`Hide`}</RnText>
          </RnTouchableOpacity>
        </View>
        <View style={css.Priv}>
          <RnIcon
            path={mdiLock}
            size={14}
            color={css.PrivText.color}
            style={css.PrivIcon}
          />
          <RnText style={css.PrivText}>
            {intl`Written on this phone · not saved`}
          </RnText>
        </View>
        {cc.lang && (
          <View style={css.Lang}>
            <RnIcon
              path={mdiTranslate}
              size={14}
              color={css.LangText.color}
              style={css.LangIcon}
            />
            <RnText style={css.LangText}>{cc.lang[0]}</RnText>
            <RnIcon
              path={mdiArrowRight}
              size={14}
              color={css.LangText.color}
              style={css.LangArrow}
            />
            <RnText style={css.LangText}>{cc.lang[1]}</RnText>
          </View>
        )}
        {!cc.lines.length && (
          <View style={css.Wait}>
            <View style={css.WaitDot} />
            <RnText style={css.WaitText}>
              {intl`Listening… words show here as you talk`}
            </RnText>
          </View>
        )}
        <View
          style={css.Lines}
          onLayout={e => setBoxH(e.nativeEvent.layout.height)}
        >
          <View onLayout={e => setWordsH(e.nativeEvent.layout.height)}>
            {shown.map((l, i) => (
              <View key={ids[start + i]} style={i > 0 && css.Line}>
                {shown[i - 1]?.you !== l.you && (
                  <RnText style={css.Who}>
                    {l.you ? intl`You` : intl`Them`}
                  </RnText>
                )}
                <RnText style={[css.Text, l.you && css.TextYou]}>
                  {l.text}
                  {/* a word joiner: the cursor never wraps to a line of its own */}
                  {i === shown.length - 1 && '\u2060'}
                  {/* Android drops an inline View's margin: a no-break space is the gap */}
                  {i === shown.length - 1 &&
                    Platform.OS === 'android' &&
                    '\u00a0'}
                  {i === shown.length - 1 && <View style={css.Cursor} />}
                </RnText>
                {!!l.orig && <RnText style={css.Orig}>{l.orig}</RnText>}
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  )
})
