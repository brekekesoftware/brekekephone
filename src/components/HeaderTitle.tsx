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
  // small title, the iPhone way (board app-scrolled): centred, clear of a 44 px button at each end
  ContainerCompact: {
    alignItems: 'center',
    paddingLeft: 56,
    paddingRight: 56,
    marginRight: 0,
  },
  // company page small header (board custom-ring .pghd): title at the left like
  // the host line under it, clear of the X at the right
  ContainerCompactLeft: {
    alignItems: 'flex-start',
    paddingLeft: 16,
  },
  Title: {
    fontWeight: 'bold',
  },
  TitleCompact: {
    fontWeight: '600',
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
  left?: boolean
}> = p => {
  const { compact, title, left } = p
  const tcss = getThemeCss()
  // compact (small header, design .pghd): 0.75rem above a 1rem 600 title, same 40 px height
  const cssContainerA = useAnimation(compact, {
    paddingTop: [8, 12],
    paddingBottom: [12, 6],
  })
  const cssTitleA = useAnimation(compact, {
    fontSize: [30, 16],
    lineHeight: [36, 22],
  })
  return (
    <Animated.View
      style={[
        css.Container,
        compact && css.ContainerCompact,
        compact && left && css.ContainerCompactLeft,
        cssContainerA,
      ]}
    >
      <AnimatedText
        singleLine
        title={!compact}
        style={[css.Title, tcss.Title, cssTitleA, compact && css.TitleCompact]}
      >
        {trimDisplayName(title)}
      </AnimatedText>
    </Animated.View>
  )
}
