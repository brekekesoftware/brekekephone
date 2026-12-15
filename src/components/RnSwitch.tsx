import { observer } from 'mobx-react'
import { darken, transparentize } from 'polished'
import type { FC } from 'react'
import type { ViewProps } from 'react-native'
import { StyleSheet, View } from 'react-native'

import { v } from '#/components/variables'
import { themed } from '#/stores/themeStore'

const css = StyleSheet.create({
  RnSwitch: {
    height: 12,
    width: 32,
    backgroundColor: darken(0.05, v.hoverBg),
    borderRadius: 12,
  },
  RnSwitch__enabled: {
    backgroundColor: v.colors.primaryFn(0.1),
  },
  // disabled only mutes the "on" colours - the off state is already grey, and both
  // parts stay green so an on row is still readable. a translucent colour rather
  // than an opacity prop: the knob overhangs the track, so fading the group lets
  // the track show through the knob and kills the boxShadow
  RnSwitch__disabled: {
    backgroundColor: transparentize(0.6, v.colors.primaryFn(0.1)),
  },
  Circle: {
    position: 'absolute',
    top: -3,
    left: -1,
    width: 18,
    height: 18,
    borderRadius: 18,
    backgroundColor: darken(0.05, v.borderBg),
    ...v.boxShadow,
  },
  Circle__enabled: {
    transform: [{ translateX: 20 }],
    backgroundColor: v.colors.primary,
  },
  Circle__disabled: {
    backgroundColor: v.colors.primaryFn(0.25),
  },
})

const switchOn = 'hsl(145, 60%, 38%)'
const getThemeCss = themed(t =>
  StyleSheet.create({
    RnSwitch: {
      height: 28,
      width: 48,
      // keeps the taller track centred where callers placed the old 12px one
      marginTop: -8,
      borderRadius: 14,
      backgroundColor: t.lineStrong,
    },
    RnSwitch__enabled: { backgroundColor: switchOn },
    RnSwitch__disabled: { backgroundColor: transparentize(0.6, switchOn) },
    // design account-advanced-locked: an off switch greys too, so it reads as read-only
    RnSwitch__offDisabled: {
      backgroundColor: transparentize(0.5, t.lineStrong),
    },
    Circle: { top: 2, left: 2, width: 24, height: 24, backgroundColor: '#fff' },
    Circle__enabled: { backgroundColor: '#fff' },
    Circle__disabled: { backgroundColor: '#fff' },
  }),
)

export const RnSwitch: FC<
  ViewProps & {
    enabled: boolean
    disabled?: boolean
  }
> = observer(({ enabled, disabled, style, ...p }) => {
  const tcss = getThemeCss()
  return (
    <View
      {...p}
      style={[
        css.RnSwitch,
        tcss.RnSwitch,
        enabled && [css.RnSwitch__enabled, tcss.RnSwitch__enabled],
        enabled &&
          disabled && [css.RnSwitch__disabled, tcss.RnSwitch__disabled],
        !enabled && disabled && tcss.RnSwitch__offDisabled,
        style,
      ]}
    >
      <View
        style={[
          css.Circle,
          tcss.Circle,
          enabled && [css.Circle__enabled, tcss.Circle__enabled],
          enabled && disabled && [css.Circle__disabled, tcss.Circle__disabled],
        ]}
      />
    </View>
  )
})
