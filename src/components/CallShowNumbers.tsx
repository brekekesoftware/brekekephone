import { observer } from 'mobx-react'
import type { FC, RefObject } from 'react'
import type {
  NativeSyntheticEvent,
  StyleProp,
  TextInput,
  TextInputSelectionChangeEventData,
  TextStyle,
} from 'react-native'
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native'

import { mdiBackspace } from '#/assets/icons'
import { RnIcon, RnTextInput, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { isLarge, tall } from '#/utils/largeFont'

const css = StyleSheet.create({
  ShowNumbers: {
    flexDirection: 'row',
  },
  ShowNumbers_DisplayTxt: {
    fontSize: 24,
    padding: 15,
    width: '100%',
  },
  ShowNumbers_BtnCall: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 40,
    height: 40,
    borderRadius: 40,
  },
  Delete: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 8,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

const getThemeCss = themed(t =>
  StyleSheet.create({
    DisplayTxt: {
      fontSize: 32,
      textAlign: 'center',
      letterSpacing: 1,
      color: t.text,
    },
  }),
)

export const ShowNumber: FC<{
  setTarget(v: string): void
  selectionChange?(
    e: NativeSyntheticEvent<TextInputSelectionChangeEventData>,
  ): void
  refInput: RefObject<TextInput | null>
  value: string
  style?: StyleProp<TextStyle>
  onDelete?(): void
  // digits come only from the app keypad (in-call tones): no phone keyboard
  noKeyboard?: boolean
}> = observer(p => {
  const { width } = useWindowDimensions()
  // the number is one word: with a large font it gets smaller until it fits its
  // line (a 30 pt digit is about 19 wide, 56 each side for the delete button)
  const { fontSize = 32, letterSpacing = 1 } =
    StyleSheet.flatten([getThemeCss().DisplayTxt, p.style]) || {}
  const digit = fontSize * 0.62 + letterSpacing
  const fit = isLarge()
    ? Math.max(1, (width - 112) / (Math.max(1, p.value.length) * digit))
    : undefined
  return (
    <View style={css.ShowNumbers}>
      <RnTextInput
        blurOnSubmit
        keyboardType='default'
        multiline
        onChangeText={p.setTarget}
        onEndEditing={() => {
          Keyboard.dismiss()
        }}
        onSelectionChange={p.selectionChange}
        ref={p.refInput}
        showSoftInputOnFocus={!p.noKeyboard}
        maxFontSizeMultiplier={fit}
        style={[
          css.ShowNumbers_DisplayTxt,
          getThemeCss().DisplayTxt,
          p.style,
          tall(64),
        ]}
        value={p.value}
      />
      {!!p.onDelete && !!p.value && (
        <RnTouchableOpacity onPress={p.onDelete} style={css.Delete}>
          <RnIcon path={mdiBackspace} color={ctx.theme.t.text2} size={28} />
        </RnTouchableOpacity>
      )}
    </View>
  )
})
