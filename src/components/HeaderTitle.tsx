import type { FC } from 'react'
import type { NativeSyntheticEvent, TextLayoutEventData } from 'react-native'
import { Animated, PixelRatio, StyleSheet } from 'react-native'

import { AnimatedText } from '#/components/RnText'
import { isIos, isWeb } from '#/config'
import { themed } from '#/stores/themeStore'
import { useAnimation } from '#/utils/animation'
import { iosBoardShift } from '#/utils/boardLine'
import { isLarge } from '#/utils/largeFont'
import { maxScale } from '#/utils/largeFontRules'
import { titleExtra } from '#/utils/titleExtra'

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
  ContainerEndRoom: { marginRight: 56 },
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
    // board contacts-pb-unnamed: a missing name ('No name') reads grey, not as a name
    TitleMuted: { color: t.text3 },
  }),
)

export const headerTitleHeight = 56
export const headerTitleCompactHeight = 40
// the big title's line (fontSize 30 / lineHeight 36)
export const titleLineHeight = 36

export const Title: FC<{
  compact: boolean
  title: string
  left?: boolean
  // left too at a large font (a web page's name)
  largeLeft?: boolean
  muted?: boolean
  // a button sits at the right end of the title line
  endRoom?: boolean
  // the room the big title needs under the header beyond one normal line
  onExtra?(extra: number): void
}> = p => {
  const { compact, title, muted } = p
  const left = p.left || (isLarge() && p.largeLeft)
  const tcss = getThemeCss()
  // compact (small header, design .pghd): 0.75rem above a 1rem 600 title, same 40 px height
  const cssContainerA = useAnimation(compact, {
    paddingTop: [8, 12],
    paddingBottom: [12, 6],
  })
  const cssTitleA = useAnimation(compact, {
    fontSize: [30, 16],
    lineHeight: [36, 22],
    // RnText cannot read an animated size, so the iPhone's baseline is set here
    top: isIos ? [iosBoardShift(30, 36), iosBoardShift(16, 22)] : [0, 0],
  })
  // board app-long-title: the big title wraps to 2 lines (then …), not a 25-character cut
  const onTextLayout = (e: NativeSyntheticEvent<TextLayoutEventData>) => {
    if (compact) {
      return
    }
    const scale = isWeb ? 1 : PixelRatio.getFontScale()
    p.onExtra?.(titleExtra(e.nativeEvent.lines.length, titleLineHeight, scale))
  }
  return (
    <Animated.View
      style={[
        css.Container,
        compact && css.ContainerCompact,
        compact && left && css.ContainerCompactLeft,
        isLarge() && p.endRoom && !compact && css.ContainerEndRoom,
        cssContainerA,
      ]}
    >
      <AnimatedText
        singleLine={compact}
        numberOfLines={compact ? 1 : 2}
        onTextLayout={onTextLayout}
        // 30 pt already: it stops growing at 1.6
        maxFontSizeMultiplier={isLarge() ? maxScale.title : undefined}
        title={!compact}
        style={[
          css.Title,
          tcss.Title,
          muted && tcss.TitleMuted,
          cssTitleA,
          compact && css.TitleCompact,
        ]}
      >
        {title.replace(/\s+/g, ' ').trim()}
      </AnimatedText>
    </Animated.View>
  )
}
