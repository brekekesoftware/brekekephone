import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useRef } from 'react'
import type { TextInput } from 'react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { mdiClose, mdiMagnify } from '#/assets/icons'
import { RnIcon } from '#/components/RnIcon'
import { RnTextInput } from '#/components/RnTextInput'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { isIos } from '#/config'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { tall } from '#/utils/largeFont'

export type HeaderSearchProps = {
  value: string
  onValueChange(v: string): void
  placeholder: string
  action?: { icon: string; label?: string; onPress(): void }
}

export const headerSearchHeight = 40
// gap over a search row that has a button beside it (design .srow margin-top)
export const searchRowGap = 12

const getCss = themed(t =>
  StyleSheet.create({
    Search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      height: headerSearchHeight,
      marginHorizontal: 16,
      paddingHorizontal: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Search__active: {
      backgroundColor: t.bg,
      borderWidth: 1,
      borderColor: t.action,
      paddingHorizontal: 11,
    },
    // flex: 0 is "0 1 0%" on web: the icon box shrinks to 0 px and the icon sits under the text
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    Input: {
      flex: 1,
      // iOS: a fixed-height field put the words of M PLUS Rounded 1c 8 pt
      // under the icon (UITextField centres by its own rule); the words keep
      // their own height and the row centres them, a tap on the box focuses
      ...(isIos ? null : { height: headerSearchHeight - 2 }),
      padding: 0,
      fontSize: 16,
      // Android adds font padding above the text: the words sat lower than the icon
      includeFontPadding: false,
      textAlignVertical: 'center',
      color: t.text,
      ...({ outlineWidth: 0 } as object),
    },
    Input__large: { height: undefined, minHeight: headerSearchHeight - 2 },
    Clear: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: t.text3,
    },
    Row: { flexDirection: 'row', gap: 8, marginRight: 16 },
    Row__search: { flex: 1, marginRight: 0 },
    Action: {
      width: headerSearchHeight,
      height: headerSearchHeight,
      borderRadius: t.radius,
      backgroundColor: t.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
  }),
)

// square button beside a search or the tabs (design .iconbtn)
export const SquareButton: FC<{
  icon: string
  label?: string
  onPress(): void
}> = observer(p => (
  <RnTouchableOpacity
    onPress={p.onPress}
    style={getCss().Action}
    accessibilityLabel={p.label}
    accessibilityRole='button'
  >
    <RnIcon path={p.icon} size={20} color={ctx.theme.t.action} />
  </RnTouchableOpacity>
))

export const HeaderSearch: FC<HeaderSearchProps> = observer(p => {
  const css = getCss()
  const t = ctx.theme.t
  const input = useRef<TextInput>(null)
  const box = (
    <Pressable
      accessible={false}
      onPress={() => input.current?.focus()}
      style={[
        css.Search,
        !!p.value && css.Search__active,
        tall(headerSearchHeight, 4),
        p.action && css.Row__search,
      ]}
    >
      <RnIcon
        path={mdiMagnify}
        size={20}
        color={p.value ? t.text : t.text3}
        style={css.Icon}
      />
      <RnTextInput
        ref={input}
        value={p.value}
        onChangeText={p.onValueChange}
        placeholder={p.placeholder}
        placeholderTextColor={t.text3}
        autoCorrect={false}
        spellCheck={false}
        style={[css.Input, !!tall(0) && css.Input__large]}
      />
      {!!p.value && (
        <RnTouchableOpacity
          onPress={() => p.onValueChange('')}
          style={css.Clear}
        >
          <RnIcon path={mdiClose} size={14} color={t.bg} />
        </RnTouchableOpacity>
      )}
    </Pressable>
  )
  if (!p.action) {
    return box
  }
  return (
    <View style={css.Row}>
      {box}
      <SquareButton {...p.action} />
    </View>
  )
})
