import { useEffect, useRef } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { Animated, Easing, Platform, View } from 'react-native'

import { ctx } from '#/stores/ctx'

// The design's spinner (screens/base.css .spin): a ring with a quiet track and
// one bright quarter. Takes the props of React Native's ActivityIndicator, whose
// iOS look is a sunburst that no board has.
export const ActivityIndicator = (p: {
  size?: 'small' | 'large' | number
  color?: string | object
  style?: StyleProp<ViewStyle>
}) => {
  const turn = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 800,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    )
    loop.start()
    return () => loop.stop()
  }, [turn])
  const t = ctx.theme.t
  const size =
    p.size === 'large' ? 40 : typeof p.size === 'number' ? p.size : 20
  const color = (p.color as string) || t.action
  // .primary .spin: on a filled button the track is the weak accent
  const onFill = color === 'white' || color === t.onAccent
  return (
    <View accessibilityRole='progressbar' style={p.style}>
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: size >= 40 ? 4 : size <= 16 ? 2 : 3,
          borderColor: onFill ? t.accentWeak : t.line,
          borderTopColor: color,
          alignSelf: 'center',
          transform: [
            {
              rotate: turn.interpolate({
                inputRange: [0, 1],
                outputRange: ['0deg', '360deg'],
              }),
            },
          ],
        }}
      />
    </View>
  )
}
