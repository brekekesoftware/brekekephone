import type { FC } from 'react'
import { useState } from 'react'
import type { StyleProp, TextStyle } from 'react-native'
import { StyleSheet, View } from 'react-native'

import { RnText } from '#/components/RnText'

// CSS text-wrap: balance for centered titles: a name that needs n lines gets
//   about 1/n of its one-line width, so the lines come out near equal (design .who h1).
//   If the narrower box makes one more line (long words), it widens again.
const css = StyleSheet.create({
  Measure: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 10000,
    alignItems: 'flex-start',
  },
  Hidden: { opacity: 0 },
  Wrap: { alignSelf: 'stretch', alignItems: 'center' },
})
export const BalancedText: FC<{
  children: string
  style?: StyleProp<TextStyle>
  lineHeight: number
}> = p => {
  const [one, setOne] = useState(0)
  const [box, setBox] = useState(0)
  const [slack, setSlack] = useState(24)
  const n = one && box ? Math.ceil(one / box) : 1
  const maxWidth = n > 1 ? Math.ceil(one / n) + slack : 0
  const balanced = maxWidth > 0 && maxWidth < box
  return (
    <View
      style={css.Wrap}
      onLayout={e => setBox(Math.floor(e.nativeEvent.layout.width))}
    >
      <View style={css.Measure} pointerEvents='none'>
        <RnText
          subTitle
          style={[p.style, css.Hidden]}
          onLayout={e => setOne(Math.ceil(e.nativeEvent.layout.width))}
        >
          {p.children}
        </RnText>
      </View>
      <RnText
        // the title font (design .who h1: --font-head)
        subTitle
        style={[p.style, balanced && { maxWidth }]}
        onLayout={e => {
          const lines = Math.round(e.nativeEvent.layout.height / p.lineHeight)
          if (balanced && lines > n) {
            setSlack(slack + 24)
          }
        }}
      >
        {p.children}
      </RnText>
    </View>
  )
}
