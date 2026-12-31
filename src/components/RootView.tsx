import { observer } from 'mobx-react'
import type { ReactNode } from 'react'
import { memo, useContext } from 'react'
import { StyleSheet, View } from 'react-native'
import {
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context'

import { v } from '#/components/variables'
import { isAndroid, isWeb } from '#/config'
import { ctx } from '#/stores/ctx'

interface RootViewProps {
  children: ReactNode
}

const css = StyleSheet.create({
  App: {
    backgroundColor: v.bg,
  },
})

export const RootView = memo(({ children }: RootViewProps) => {
  const s = [StyleSheet.absoluteFill, css.App]

  if (isWeb) {
    return <View style={s}>{children}</View>
  }

  return (
    <SafeAreaProvider>
      <InsetView>{children}</InsetView>
    </SafeAreaProvider>
  )
})

// a SafeAreaView root commits insets from the UI thread; on Android that raced JS mounts (addViewAt crash)
// the status bar and home bar areas take the theme's page colour (the design has no white strip)
const InsetView = observer(({ children }: RootViewProps) => {
  const i = useSafeAreaInsets()
  const padding = {
    paddingTop: i.top,
    paddingBottom: i.bottom,
    paddingLeft: i.left,
    paddingRight: i.right,
  }
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        css.App,
        { backgroundColor: ctx.theme.t.bg },
        padding,
      ]}
    >
      {children}
    </View>
  )
})

// a bottom sheet runs under the home bar to the screen's edge (design: no
// strip under the sheet); the root leaves the home bar out, so reach past it
// web has no provider: no inset, the sheet keeps its 40 px pad
// design .sheet pads 40 on a frame that holds the home bar (34): the buttons
// end 6 above it; a taller bar still keeps that 6
export const sheetBottomPad = (bottom: number) => Math.max(40, bottom + 6)
export const useSheetBottom = () => {
  const bottom = useContext(SafeAreaInsetsContext)?.bottom || 0
  // A68: Android's nav bar is the board's home bar, so only the 16 over it is
  // left, whether the app runs above the bar (no inset) or under it
  return isAndroid
    ? { bottom: -bottom, paddingBottom: bottom + 16 }
    : { bottom: -bottom, paddingBottom: sheetBottomPad(bottom) }
}
