import { forwardRef, useState } from 'react'
import type { TextInputProps, TextStyle } from 'react-native'
import { StyleSheet, TextInput } from 'react-native'

import { getFontCss } from '#/components/RnText'
import { v } from '#/components/variables'
import { isAndroid, isIos, isWeb } from '#/config'
import { themed } from '#/stores/themeStore'
import { jaPhraseWrap } from '#/utils/jaPhraseWrap'
import { isLarge } from '#/utils/largeFont'
import { hintCap } from '#/utils/largeFontRules'
import {
  centredLine,
  fixedHeightLine,
  hintBreak,
  placeholderLine,
} from '#/utils/placeholderLine'

// the design's caret is the action colour (.field.active .caret: var(--action));
// iOS draws the caret and the selection with selectionColor, Android has cursorColor for the caret alone
const caretCss = themed(t =>
  isWeb ? {} : isIos ? { selectionColor: t.action } : { cursorColor: t.action },
)

const css = StyleSheet.create({
  RnTextInput: {
    position: 'relative',
    fontSize: v.fontSize,
    fontWeight: v.fontWeight,
    fontFamily: v.fontFamily,
    color: v.color,
    // iOS reuses a native field after another page closes; a field with no
    // paragraph style (no textAlign, no lineHeight) kept the old one, e.g. the
    // Keypad number's 36 pt line, and the Recents search words sat 8 pt low
    // and were cut. A textAlign always sends a fresh paragraph style.
    ...(isIos ? { textAlign: 'left' as const } : null),
  },
})

export type RnTextInputProps = TextInputProps & {
  disabled?: boolean
}

// With the phone's large font a one-line field becomes a field that wraps: the
// whole hint and the whole value are shown (a server address lost its start).
// Return still sends the field and puts no line break in it.
const wrapping = (p: RnTextInputProps, style: unknown) => {
  if (isWeb || !isLarge() || p.secureTextEntry) {
    return null
  }
  if (p.multiline) {
    // a field that wraps by itself: only its empty hint must not break a word
    // (the chat's "Message" read "Messag / e")
    return !p.value && p.placeholder
      ? { props: { placeholder: p.placeholder }, style: null }
      : null
  }
  const h = (StyleSheet.flatten(style as TextInputProps['style']) || {}).height
  return {
    props: {
      multiline: true,
      submitBehavior: 'blurAndSubmit' as const,
      // 名前・内線番号で is one phrase, wider than the field: it may break after ・
      placeholder:
        p.placeholder &&
        jaPhraseWrap(p.placeholder).replace(/・\u2060/g, '・\u200b'),
      accessibilityLabel: p.accessibilityLabel || p.placeholder,
      onChangeText:
        p.onChangeText &&
        ((text: string) => p.onChangeText?.(text.replace(/\n/g, ''))),
    },
    style:
      typeof h !== 'number'
        ? null
        : {
            // Android's own padding and the font's made the line taller than the
            // field: it scrolled and cut the top of the typed letter
            ...(p.placeholder
              ? null
              : fixedHeightLine({ height: h }, false, isAndroid)),
            // Android measured an empty wrapping field two lines high
            ...(isAndroid && !p.value && !p.defaultValue && !p.placeholder
              ? { height: h, minHeight: h }
              : { height: undefined, minHeight: h }),
          },
  }
}

export const RnTextInput = forwardRef(
  ({ keyboardType, style, ...props }: RnTextInputProps, ref) => {
    const large = wrapping(props, style)
    const [width, setWidth] = useState(0)
    const s = large
      ? (StyleSheet.flatten(style as TextInputProps['style']) as TextStyle)
      : null
    const cap =
      s &&
      hintCap(
        // a value's long word (a server address) gets smaller too, not broken
        `${large?.props.placeholder || ''} ${props.value || ''}`,
        width -
          2 * Number(s.paddingHorizontal ?? s.padding ?? s.paddingLeft ?? 0),
        s.fontSize || css.RnTextInput.fontSize,
      )
    const p: RnTextInputProps = large
      ? {
          ...props,
          ...large.props,
          ...(cap ? { maxFontSizeMultiplier: cap } : null),
          onLayout: e => {
            setWidth(e.nativeEvent.layout.width)
            props.onLayout?.(e)
          },
        }
      : props
    return (
      <TextInput
        autoCapitalize='none'
        {...caretCss()}
        {...hintBreak(p, isIos)}
        ref={ref as (instance: unknown) => void}
        {...p}
        keyboardType={
          (isWeb ? null : keyboardType) as TextInputProps['keyboardType']
        }
        // typed text uses the app style's font, like the labels around it
        style={[
          css.RnTextInput,
          getFontCss().body,
          style,
          // Android cut the top of the hint in a field with a lineHeight (and drew password dots high); hint fields only (keypad-typed)
          placeholderLine(StyleSheet.flatten(style), centredLine(p), isAndroid),
          large && !props.multiline
            ? large.style
            : fixedHeightLine(
                StyleSheet.flatten(style),
                p.multiline,
                isAndroid,
              ),
        ]}
      />
    )
  },
)
