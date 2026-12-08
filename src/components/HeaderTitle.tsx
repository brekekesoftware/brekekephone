import type { FC } from 'react'
import { Animated, StyleSheet } from 'react-native'

import { trimDisplayName } from '#/components/CallBar'
import { AnimatedText } from '#/components/RnText'
import { themed } from '#/stores/themeStore'
import { useAnimation } from '#/utils/animation'

const css = StyleSheet.create({
  Container: {
    paddingLeft: 16,
    marginRight: 25,
  },
  Title: {
    fontWeight: 'bold',
  },
})

const getThemeCss = themed(t =>
  StyleSheet.create({
    Title: { color: t.text },
  }),
)

export const headerTitleHeight = 56
export const headerTitleCompactHeight = 40

export const Title: FC<{
  compact: boolean
  title: string
}> = p => {
  const { compact, title } = p
  const tcss = getThemeCss()
  const cssContainerA = useAnimation(compact, {
    paddingTop: [8, 10],
    paddingBottom: [12, 8],
  })
  const cssTitleA = useAnimation(compact, {
    fontSize: [30, 17],
    lineHeight: [36, 22],
  })
  return (
    <Animated.View style={[css.Container, cssContainerA]}>
      <AnimatedText
        singleLine
        title={!compact}
        style={[css.Title, tcss.Title, cssTitleA]}
      >
        {trimDisplayName(title)}
      </AnimatedText>
    </Animated.View>
  )
}
