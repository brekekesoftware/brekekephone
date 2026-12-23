import { lowerFirst } from 'lodash'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { FooterActions } from '#/components/FooterActions'
import { Navigation, useTabBarBottom } from '#/components/FooterNavigation'
import { ToggleKeyboard } from '#/components/FooterToggleKeyboard'
import { v } from '#/components/variables'
import { isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { arrToMap } from '#/utils/arrToMap'

// BUG-1220 followup: lift footer above IME on android 15+ where window doesn't
// shrink, otherwise chat input and keypad toggle icon stay hidden behind keyboard
const shouldApplyKbPadding = isAndroid && Number(Platform.Version) >= 35

const css = StyleSheet.create({
  Footer: {
    position: 'absolute',
    bottom: 0,
    right: 0,
  },
  Footer__noKeyboard: {
    left: 0,
    paddingBottom: 0,
  },
  //
  // fix bug margin auto can not be used
  ActionsOuter: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 10,
    marginVertical: 8,
  },
  ActionsSpacing: {
    flex: 1,
  },
  //
  ActionsInner: {
    flexDirection: 'row',
    width: '100%',
    minWidth: 260,
    maxWidth: v.maxModalWidth,
  },
})

export const Footer: FC<{
  menu: string
  isTab?: boolean
}> = observer(props => {
  const fabProps: {
    onNext?(): void
    render: Function
    onShowKeyboard(): void
  } = arrToMap(
    Object.keys(props).filter(k => k.startsWith('fab')),
    (k: string) => lowerFirst(k.replace('fab', '')),
    (k: string) => props[k as keyof typeof props],
  ) as any
  const { menu, isTab } = props
  const { onNext, render } = fabProps
  const tabBar = useTabBarBottom()
  if (
    !render &&
    ((!menu && !onNext && !RnKeyboard.isKeyboardShowing) ||
      RnKeyboard.isKeyboardAnimating)
  ) {
    return null
  }
  const bottomOffset =
    shouldApplyKbPadding && RnKeyboard.isKeyboardShowing
      ? RnKeyboard.keyboardHeight
      : 0
  // only the tab bar runs under the home bar; action buttons stay above it
  const tabBarOnly =
    !render && !onNext && !!menu && !isTab && !RnKeyboard.isKeyboardShowing
  return (
    <View
      style={[
        css.Footer,
        { bottom: tabBarOnly ? -tabBar.reach : bottomOffset },
        (render || !RnKeyboard.isKeyboardShowing) && [
          css.Footer__noKeyboard,
          { backgroundColor: ctx.theme.t.bg },
        ],
      ]}
    >
      {render ? (
        render()
      ) : RnKeyboard.isKeyboardShowing ? (
        <ToggleKeyboard {...fabProps} />
      ) : onNext ? (
        <View style={css.ActionsOuter}>
          <View style={css.ActionsSpacing} />
          <View style={css.ActionsInner}>
            <FooterActions {...fabProps} />
          </View>
          <View style={css.ActionsSpacing} />
        </View>
      ) : null}
      {!RnKeyboard.isKeyboardShowing && menu && !isTab && (
        <Navigation
          menu={menu}
          // Android's bar is lower than the default 56 on every page; a
          // floating pill keeps the default
          height={
            tabBarOnly || (isAndroid && !ctx.theme.t.tabFloating)
              ? tabBar.height
              : undefined
          }
        />
      )}
    </View>
  )
})
