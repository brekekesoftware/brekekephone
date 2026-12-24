import { forwardRef } from 'react'
import type { TextInputProps } from 'react-native'
import { StyleSheet, TextInput } from 'react-native'

import { getFontCss } from '#/components/RnText'
import { v } from '#/components/variables'
import { isAndroid, isIos, isWeb } from '#/config'
import { themed } from '#/stores/themeStore'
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

export const RnTextInput = forwardRef(
  ({ keyboardType, style, ...props }: RnTextInputProps, ref) => (
    <TextInput
      autoCapitalize='none'
      {...caretCss()}
      {...hintBreak(props, isIos)}
      ref={ref as (instance: unknown) => void}
      {...props}
      keyboardType={
        (isWeb ? null : keyboardType) as TextInputProps['keyboardType']
      }
      // typed text uses the app style's font, like the labels around it
      style={[
        css.RnTextInput,
        getFontCss().body,
        style,
        // Android cut the top of the hint in a field with a lineHeight (and drew password dots high); hint fields only (keypad-typed)
        placeholderLine(
          StyleSheet.flatten(style),
          centredLine(props),
          isAndroid,
        ),
        fixedHeightLine(StyleSheet.flatten(style), props.multiline, isAndroid),
      ]}
    />
  ),
)
