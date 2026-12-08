import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'

import { RnIcon, RnText } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'

const getCss = themed(t =>
  StyleSheet.create({
    Empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingBottom: 64,
    },
    EmptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      marginBottom: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    EmptyTitle: {
      color: t.text,
      fontSize: 20,
      lineHeight: 28,
      fontWeight: '600',
    },
    EmptyHelp: {
      marginTop: 4,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
    },
  }),
)

export const EmptyState = observer(
  (p: { icon: string; title: string; help: string }) => {
    const css = getCss()
    return (
      <View style={css.Empty}>
        <View style={css.EmptyIcon}>
          <RnIcon path={p.icon} color={ctx.theme.t.text3} size={32} />
        </View>
        <RnText style={css.EmptyTitle}>{p.title}</RnText>
        <RnText style={css.EmptyHelp}>{p.help}</RnText>
      </View>
    )
  },
)
