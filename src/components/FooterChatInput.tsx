import { action, observable } from 'mobx'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect } from 'react'
import type {
  NativeSyntheticEvent,
  TextInputKeyPressEventData,
  TextInputSelectionChangeEventData,
} from 'react-native'
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'

import {
  mdiEmoticonOutline,
  mdiPaperclip,
  mdiSend,
  mdiSpark,
} from '#/assets/icons'
import {
  RnIcon,
  RnText,
  RnTextInput,
  RnTouchableOpacity,
} from '#/components/Rn'
import { isAndroid, isWeb } from '#/config'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'

// design .compose: file, emoji, a round grey box, send (filled when there is text)
export const composeHeight = 56
// the bar's height now: the box grows with a long message (board chat-send-failed),
// and the thread and the toast keep clear of it
export const composeSize = observable({ height: composeHeight, shown: 0 })
const showCompose = action((n: number) => {
  composeSize.shown += n
})
const setComposeHeight = action((h: number) => {
  if (Math.round(h) !== composeSize.height) {
    composeSize.height = Math.round(h)
  }
})
// lines of text the box shows before it scrolls inside
const maxLines = 5
// design .hints: one row of tappable reply hints over the compose bar
export const hintsHeight = 52
const waitWidths = [96, 128, 80]

const getCss = themed(t =>
  StyleSheet.create({
    Hints: { height: hintsHeight, flexGrow: 0 },
    HintsInner: { alignItems: 'center', paddingLeft: 16, paddingRight: 8 },
    HintIcon: { marginRight: 8 },
    Hint: {
      height: 36,
      marginRight: 8,
      paddingHorizontal: 14,
      justifyContent: 'center',
      borderRadius: 18,
      backgroundColor: t.accentWeak,
    },
    Hint__wait: { backgroundColor: t.surface },
    HintText: { color: t.action, fontSize: 15, fontWeight: '600' },
    Compose: {
      minHeight: composeHeight,
      flexDirection: 'row',
      // the buttons stay at the bottom line of a tall box
      alignItems: 'flex-end',
      paddingVertical: 8,
      paddingHorizontal: 8,
      // design .compose: border-top var(--divider), set only by Kawaii Soft (dashed)
      borderTopWidth: t.dividerStyle === 'dashed' ? 1 : 0,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
      backgroundColor: t.bg,
    },
    Btn: {
      width: 40,
      height: 40,
      marginRight: 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
    },
    Send: { marginLeft: 4, marginRight: 0 },
    Send__on: { backgroundColor: t.accent },
    Box: {
      flex: 1,
      minWidth: 0,
      minHeight: 40,
      // one line fills the 40 pt: the line is about 20 on iPhone, 23 in Noto Sans JP
      paddingVertical: isAndroid ? 8 : 10,
      paddingHorizontal: 16,
      borderRadius: 20,
      backgroundColor: t.surface,
      color: t.text,
      fontSize: 16,
      // A55 (Samsung, Noto Sans JP): the font's own line with its padding is
      // taller than the 28 pt inside the pill, so Android drew 'Message' at
      // the top (board chat-load-failed); centre it without font padding
      ...(isAndroid
        ? { includeFontPadding: false, textAlignVertical: 'center' as const }
        : null),
      // a textarea keeps one row by itself
      ...(isWeb ? ({ fieldSizing: 'content' } as object) : null),
    },
    Icon: { color: t.text3 },
    IconOn: { color: t.action },
    OnAccent: { color: t.onAccent },
  }),
)

export const ChatInput: FC<{
  onEmojiTurnOn?(): void
  // the emoji panel is open: its button takes the action colour (design .compose button.on)
  emojiOn?: boolean
  onSelectionChange?(
    event: NativeSyntheticEvent<TextInputSelectionChangeEventData>,
  ): void
  onTextChange(txt: string): void
  onTextSubmit(): void
  openFileRnPicker(): void
  text: string
  // reply hints from the AI model: 'wait' shows grey places while they come
  hints?: string[] | 'wait'
  onHint?(text: string): void
}> = observer(p => {
  const css = getCss()
  const { width } = useWindowDimensions()
  const { fontScale } = useWindowDimensions()
  const {
    onEmojiTurnOn,
    onSelectionChange,
    onTextChange,
    onTextSubmit,
    openFileRnPicker,
    text,
    hints,
    onHint,
  } = p
  const on = !!text.trim()
  useEffect(() => {
    showCompose(1)
    return () => {
      showCompose(-1)
      setComposeHeight(composeHeight)
    }
  }, [])
  // the web textarea: Return sends, Shift+Return is a new line, a kana choice does not send
  const onKeyPress = (e: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
    const k = e.nativeEvent as unknown as KeyboardEvent
    if (
      k.key === 'Enter' &&
      !k.shiftKey &&
      !k.isComposing &&
      k.keyCode !== 229
    ) {
      e.preventDefault()
      onTextSubmit()
    }
  }
  return (
    <View>
      {!!hints && (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps='always'
          showsHorizontalScrollIndicator={false}
          style={css.Hints}
          contentContainerStyle={css.HintsInner}
        >
          <RnIcon
            path={mdiSpark}
            size={16}
            color={css.Icon.color}
            style={css.HintIcon}
          />
          {hints === 'wait'
            ? waitWidths.map(w => (
                <View
                  key={w}
                  style={[css.Hint, css.Hint__wait, { width: w }]}
                />
              ))
            : hints.map(h => (
                <RnTouchableOpacity
                  key={h}
                  onPress={() => onHint?.(h)}
                  style={[css.Hint, { maxWidth: width - 56 }]}
                >
                  <RnText singleLine style={css.HintText}>
                    {h}
                  </RnText>
                </RnTouchableOpacity>
              ))}
        </ScrollView>
      )}
      <View
        style={css.Compose}
        onLayout={e => setComposeHeight(e.nativeEvent.layout.height)}
      >
        <RnTouchableOpacity
          accessibilityLabel={intl`Send a file`}
          onPress={openFileRnPicker}
          style={css.Btn}
        >
          <RnIcon path={mdiPaperclip} size={24} color={css.Icon.color} />
        </RnTouchableOpacity>
        <RnTouchableOpacity
          accessibilityLabel={intl`Emoji`}
          onPress={() => {
            // the emoji panel takes the keyboard's place (design chat-emoji), never both on screen
            if (!p.emojiOn) {
              Keyboard.dismiss()
            }
            onEmojiTurnOn?.()
          }}
          style={css.Btn}
        >
          <RnIcon
            path={mdiEmoticonOutline}
            size={24}
            color={p.emojiOn ? css.IconOn.color : css.Icon.color}
          />
        </RnTouchableOpacity>
        <RnTextInput
          multiline
          // Return sends and keeps the keyboard; pasted line breaks stay
          submitBehavior='submit'
          onKeyPress={isWeb ? onKeyPress : undefined}
          onChangeText={onTextChange}
          // typing again brings the keyboard back in place of the emoji panel
          onFocus={() => p.emojiOn && onEmojiTurnOn?.()}
          onSelectionChange={onSelectionChange}
          onSubmitEditing={onTextSubmit}
          placeholder={intl`Message`}
          placeholderTextColor={css.Icon.color}
          style={[css.Box, { maxHeight: 20 + maxLines * 21 * fontScale }]}
          value={text}
        />
        <RnTouchableOpacity
          accessibilityLabel={intl`Send`}
          onPress={onTextSubmit}
          style={[css.Btn, css.Send, on && css.Send__on]}
        >
          <RnIcon
            path={mdiSend}
            size={24}
            color={on ? css.OnAccent.color : css.Icon.color}
          />
        </RnTouchableOpacity>
      </View>
    </View>
  )
})
