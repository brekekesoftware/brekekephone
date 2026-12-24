import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'

import { mdiPause } from '#/assets/icons'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { Duration } from '#/stores/timerStore'
import { isStacked } from '#/utils/largeFont'

const getCss = themed(t =>
  StyleSheet.create({
    Card: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderRadius: t.radiusLg,
      backgroundColor: t.surface,
    },
    Icon: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
    },
    Info: {
      flex: 1,
      marginLeft: 12,
    },
    Name: {
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
    },
    Sub: {
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
    },
    // large font: the time goes under the name
    Stacked: { flexWrap: 'wrap' },
    Stacked_Info: { minWidth: '75%' },
    Time: {
      marginLeft: 12,
      color: t.warn,
      fontSize: 16,
      fontWeight: '600',
    },
  }),
)

export const HeldCallCard = observer(
  (p: { name: string; sub: string; since: number; onPress?: () => void }) => {
    const css = getCss()
    return (
      <RnTouchableOpacity
        disabled={!p.onPress}
        onPress={p.onPress}
        style={[css.Card, isStacked() && css.Stacked]}
      >
        <RnIcon
          path={mdiPause}
          color={ctx.theme.t.warn}
          size={20}
          style={css.Icon}
        />
        <View style={[css.Info, isStacked() && css.Stacked_Info]}>
          <RnText style={css.Name} numberOfLines={2}>
            {p.name}
          </RnText>
          <RnText style={css.Sub}>{p.sub}</RnText>
        </View>
        <Duration style={css.Time}>{p.since}</Duration>
      </RnTouchableOpacity>
    )
  },
)
