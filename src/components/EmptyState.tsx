import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'

import { LayoutScrollView } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isIos } from '#/config'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { boxHeight, isLarge } from '#/utils/largeFont'

const getCss = themed(t =>
  StyleSheet.create({
    Empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingBottom: 64,
    },
    Empty__scroll: { flex: undefined, flexGrow: 1 },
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
      textAlign: 'center',
    },
    EmptyHelp: {
      marginTop: 4,
      // design .empty p: margin 4 above, 24 below (also with no button: the block sits higher)
      marginBottom: 24,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
    },
    // design .empty p has room under it: without it the words sat 4.7 pt under the board's on iPhone and
    // 3.8 pt on Android (the bar at the bottom takes the rest of that room)
    EmptyHelpLast: { marginBottom: isIos ? 9.4 : 7.6 },
    // the text starts 24 under the help, as the buttons do
    EmptyAction: { marginTop: -8, paddingVertical: 8, paddingHorizontal: 16 },
    EmptyActionText: { color: t.action, fontSize: 16, fontWeight: '600' },
    // design .empty .primary (e.g. chat-load-failed): a filled button
    EmptyPrimary: {
      ...boxHeight(48),
      paddingHorizontal: 32,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    EmptyPrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    // design .empty .secondary (e.g. contacts-buddy-empty): an outlined button
    EmptySecondary: {
      ...boxHeight(48),
      // the board draws the edge inside its 24
      paddingHorizontal: 23,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
  }),
)

export const EmptyState = observer(
  (p: {
    icon: string
    title: string
    help: string
    action?: {
      label: string
      onPress: () => void
      primary?: boolean
      secondary?: boolean
    }
  }) => {
    const css = getCss()
    // large font: the words can be taller than the page under the header
    const Container = isLarge() ? LayoutScrollView : View
    const Outer = isLarge()
      ? { contentContainerStyle: [css.Empty, css.Empty__scroll] }
      : null
    return (
      <Container {...(Outer || { style: css.Empty })}>
        <View style={css.EmptyIcon}>
          <RnIcon path={p.icon} color={ctx.theme.t.text3} size={32} />
        </View>
        <RnText style={css.EmptyTitle}>{p.title}</RnText>
        <RnText style={[css.EmptyHelp, !p.action && css.EmptyHelpLast]}>
          {p.help}
        </RnText>
        {!!p.action && (
          <RnTouchableOpacity
            style={
              p.action.primary
                ? css.EmptyPrimary
                : p.action.secondary
                  ? css.EmptySecondary
                  : css.EmptyAction
            }
            onPress={p.action.onPress}
          >
            <RnText
              style={
                p.action.primary ? css.EmptyPrimaryText : css.EmptyActionText
              }
            >
              {p.action.label}
            </RnText>
          </RnTouchableOpacity>
        )}
      </Container>
    )
  },
)
