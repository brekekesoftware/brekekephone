import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg'

import { ctx } from '#/stores/ctx'

const css = StyleSheet.create({
  Fill: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
})

// the paper dots of the Wa Modern style (design --bg-image): two dot grids,
// 7 px and 11 px apart, the second moved by 3, 5 so they never line up
export const ThemeTexture = observer(() => {
  if (!ctx.theme.t.bgDots) {
    return null
  }
  return (
    <View pointerEvents='none' style={css.Fill}>
      <Svg width='100%' height='100%'>
        <Defs>
          <Pattern
            id='dotsA'
            width={7}
            height={7}
            patternUnits='userSpaceOnUse'
          >
            <Circle cx={3.5} cy={3.5} r={1} fill='hsla(30, 30%, 40%, 0.09)' />
          </Pattern>
          <Pattern
            id='dotsB'
            x={3}
            y={5}
            width={11}
            height={11}
            patternUnits='userSpaceOnUse'
          >
            <Circle cx={5.5} cy={5.5} r={1} fill='hsla(30, 30%, 40%, 0.07)' />
          </Pattern>
        </Defs>
        <Rect width='100%' height='100%' fill='url(#dotsA)' />
        <Rect width='100%' height='100%' fill='url(#dotsB)' />
      </Svg>
    </View>
  )
})
