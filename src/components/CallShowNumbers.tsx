import { observer } from 'mobx-react'
import type { FC, RefObject } from 'react'
import type {
  NativeSyntheticEvent,
  StyleProp,
  TextInput,
  TextInputSelectionChangeEventData,
  TextStyle,
} from 'react-native'
import { Keyboard, StyleSheet, View } from 'react-native'

import { RnTextInput } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'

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
  placeholder?: string
  style?: StyleProp<TextStyle>
}> = observer(p => (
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
      placeholder={p.placeholder ?? intl`Enter your number`}
      placeholderTextColor={ctx.theme.t.text3}
      ref={p.refInput}
      style={[css.ShowNumbers_DisplayTxt, getThemeCss().DisplayTxt, p.style]}
      value={p.value}
    />
  </View>
))
