import type { FC } from 'react'
import type { ViewProps } from 'react-native'
import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { v } from '#/components/variables'

const css = StyleSheet.create({
  Icon: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

export const RnIcon: FC<
  ViewProps & {
    color?: string
    path: string
    size?: number
    viewBox?: string
  }
> = ({ color, path, size = v.iconSize, viewBox, style, ...p }) => {
  // flexGrow 0 with basis 'auto' next to text: with this box's flex: 1, iOS layout makes it
  //   0 px wide and the icon sits under the word (seen on the iPhone; the web keeps the
  //   icon's width). A number basis gives both the icon's width.
  const f = StyleSheet.flatten(style) || {}
  const fixed =
    f.flexGrow === 0 &&
    (f.flexBasis === undefined || f.flexBasis === 'auto') &&
    f.width === undefined
      ? { flexBasis: size }
      : null
  return (
    <View {...p} style={[css.Icon, style, fixed]}>
      <Svg
        height={size}
        /* 24 is the regular size of the @mdi/js package */
        viewBox={viewBox || '0 0 24 24'}
        width={size}
      >
        <Path d={path} fill={color || 'black'} />
      </Svg>
    </View>
  )
}
