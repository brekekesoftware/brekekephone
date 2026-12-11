import { observer } from 'mobx-react'
import { transparentize } from 'polished'
import type { FC } from 'react'
import { StyleSheet } from 'react-native'

import { mdiDotsVertical } from '#/assets/icons'
import { AnimatedSize } from '#/components/AnimatedSize'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { v } from '#/components/variables'
import { ctx } from '#/stores/ctx'

const css = StyleSheet.create({
  Backdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: transparentize(0.8, 'black'),
    ...v.backdropZindex,
  },
  //
  Dropdown: {
    position: 'absolute',
    top: 60,
    right: 15,
    width: 250,
    ...v.boxShadow,
    ...v.backdropZindex,
  },
  Dropdown__compact: {
    top: 35,
  },
  Inner: {
    borderRadius: v.borderRadius,
    backgroundColor: v.bg,
  },
  //
  Item: {
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderBottomWidth: 1,
    borderColor: v.borderBg,
  },
  Item__last: {
    borderBottomWidth: 0,
  },
  //
  // fills the 44 px box its parent gives it, the dots in the middle
  Btn: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

export type HeaderDropdownItem = Partial<{
  danger: boolean
  // a menu with this one item shows as this icon instead of the ⋮
  icon: string
  label: string
  onPress(): void
  primary: boolean
  warning: boolean
}>
export const Dropdown: FC<{
  close(): void
  compact: boolean
  dropdown: HeaderDropdownItem[]
}> = p => {
  const { close, compact, dropdown } = p
  return (
    <>
      <RnTouchableOpacity
        activeOpacity={1}
        onPress={close}
        style={css.Backdrop}
      />
      <AnimatedSize
        innerStyle={css.Inner}
        style={[css.Dropdown, compact && css.Dropdown__compact]}
      >
        {dropdown.map(({ danger, label, onPress, primary, warning }, i) => (
          <RnTouchableOpacity
            key={i}
            onPress={() => {
              close()
              onPress?.()
            }}
            style={[css.Item, i === dropdown.length - 1 && css.Item__last]}
          >
            <RnText {...{ primary, warning, danger }}>{label}</RnText>
          </RnTouchableOpacity>
        ))}
      </AnimatedSize>
    </>
  )
}

// the dots take the theme's text colour (black was lost on a dark app style)
export const DropdownBtn: FC<{ onPress(): void }> = observer(({ onPress }) => (
  <RnTouchableOpacity
    accessibilityLabel='More options'
    onPress={onPress}
    testID='More options'
    style={css.Btn}
  >
    <RnIcon path={mdiDotsVertical} color={ctx.theme.t.text} />
  </RnTouchableOpacity>
))

// a ⋮ menu with one item is that item's icon, in the theme's action colour
export const DropdownIconBtn: FC<{ item: HeaderDropdownItem }> = observer(
  ({ item }) => (
    <RnTouchableOpacity
      accessibilityLabel={item.label}
      accessibilityRole='button'
      onPress={item.onPress}
      testID={item.label}
      style={css.Btn}
    >
      <RnIcon path={item.icon || ''} color={ctx.theme.t.action} />
    </RnTouchableOpacity>
  ),
)
