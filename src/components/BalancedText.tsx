import type { FC } from 'react'
import { useState } from 'react'
import type { StyleProp, TextStyle } from 'react-native'
import { StyleSheet, View } from 'react-native'

import { RnText } from '#/components/RnText'

// CSS text-wrap: balance for centered text: a name that needs n lines gets
//   about 1/n of its one-line width, so the lines come out near equal (design .who h1).
//   If that box makes one more line, it widens by 8 until it does not, then takes the
//   last step again by 2: the narrowest box that keeps n lines, which is what CSS picks. A set width (not a max) so each
//   step changes the frame and onLayout runs again.
const css = StyleSheet.create({
  Measure: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 10000,
    alignItems: 'flex-start',
  },
  // its own width, also when the caller's style stretches it
  Hidden: { opacity: 0, alignSelf: 'flex-start' },
  Wrap: { alignSelf: 'stretch', alignItems: 'center' },
})
export const BalancedText: FC<{
  children: string
  style?: StyleProp<TextStyle>
  lineHeight: number
  // words under a title: the body font, not the title font
  body?: boolean
}> = p => {
  const [one, setOne] = useState(0)
  const [box, setBox] = useState(0)
  const [slack, setSlack] = useState(0)
  const [step, setStep] = useState(8)
  const n = one && box ? Math.ceil(one / box) : 1
  const maxWidth = n > 1 ? Math.ceil(one / n) + slack : 0
  const balanced = maxWidth > 0 && maxWidth < box
  return (
    <View
      style={css.Wrap}
      onLayout={e => setBox(Math.floor(e.nativeEvent.layout.width))}
    >
      {/* only measured: a screen reader must not read the words twice */}
      <View style={css.Measure} pointerEvents='none' aria-hidden>
        <RnText
          subTitle={!p.body}
          style={[p.style, css.Hidden]}
          onLayout={e => setOne(Math.ceil(e.nativeEvent.layout.width))}
        >
          {p.children}
        </RnText>
      </View>
      <RnText
        // the title font (design .who h1: --font-head)
        subTitle={!p.body}
        style={[p.style, balanced && { width: maxWidth, alignSelf: 'center' }]}
        onLayout={e => {
          const lines = Math.round(e.nativeEvent.layout.height / p.lineHeight)
          if (balanced && lines > n) {
            setSlack(slack + step)
          } else if (balanced && slack && step === 8) {
            setStep(2)
            setSlack(slack - 6)
          }
        }}
      >
        {p.children}
      </RnText>
    </View>
  )
}
