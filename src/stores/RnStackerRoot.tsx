import { observer } from 'mobx-react'
import type { ReactComponentLike } from 'prop-types'
import type { FC } from 'react'
import { Animated, Dimensions, StyleSheet, View } from 'react-native'

import { v } from '#/components/variables'
import { ctx } from '#/stores/ctx'
import { RnStacker } from '#/stores/RnStacker'
import { useAnimationOnDidMount } from '#/utils/animation'

const css = StyleSheet.create({
  Stack: {
    backgroundColor: v.bg,
  },
  Stack__hidden: {
    opacity: 0,
  },
})

const Stack: FC<{
  Component: ReactComponentLike
  isRoot?: boolean
  isBackgroundStack: boolean
}> = observer(({ Component, ...p }) => {
  const x = useAnimationOnDidMount({
    translateX: [Dimensions.get('screen').width, 0],
  })
  const OuterComponent = p.isRoot ? View : Animated.View
  // board v05-call: the screen reader reads only the page on top; the call page is drawn
  // over the stacks (App.tsx RenderAllCalls), so the stack under it must be hidden too
  const a11yHidden = p.isBackgroundStack || !!ctx.call.inPageCallManage
  return (
    <OuterComponent
      accessibilityElementsHidden={a11yHidden}
      importantForAccessibility={a11yHidden ? 'no-hide-descendants' : 'auto'}
      style={[
        StyleSheet.absoluteFill,
        css.Stack,
        // the tab bar runs under the home bar, below the call page edge (iPhone)
        (p.isBackgroundStack || !!ctx.call.inPageCallManage) &&
          css.Stack__hidden,
        !p.isRoot && { transform: [x] },
      ]}
    >
      <Component {...p} />
    </OuterComponent>
  )
})

export const RnStackerRoot = observer(() => (
  <>
    {RnStacker.stacks.map((s, i) => (
      <Stack
        isBackgroundStack={
          !(i + 1 === RnStacker.stacks.length) &&
          !(i + 2 === RnStacker.stacks.length && RnStacker.stackAnimating)
        }
        key={i}
        {...s}
      />
    ))}
  </>
))
