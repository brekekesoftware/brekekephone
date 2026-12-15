import { observer } from 'mobx-react'
import type { FC } from 'react'
import { StyleSheet, View } from 'react-native'

import { menus } from '#/components/navigationConfig'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'

export const getUnreadCss = themed(t =>
  StyleSheet.create({
    Unread: {
      position: 'absolute',
      top: -6,
      left: 22,
      minWidth: 22,
      height: 22,
      paddingHorizontal: 5,
      borderWidth: 2,
      borderColor: t.tabBg,
      borderRadius: 11,
      backgroundColor: t.missed,
      justifyContent: 'center',
    },
    UnreadText: {
      color: t.onAccent,
      fontSize: 11,
      lineHeight: 18,
      fontWeight: '700',
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
  }),
)

const getCss = themed(t =>
  StyleSheet.create({
    Navigation: {
      flexDirection: 'row',
      alignSelf: 'stretch',
      height: 56,
      backgroundColor: t.tabBg,
      borderTopWidth: 1,
      borderTopColor: t.line,
      ...(t.tabFloating && {
        marginHorizontal: 12,
        marginBottom: 16,
        marginTop: 4,
        borderTopWidth: 0,
        borderRadius: 24,
        shadowColor: 'hsl(340, 40%, 50%)',
        shadowOpacity: 0.12,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 4 },
        elevation: 4,
      }),
    },
    // design: 0.5rem above a 1.5rem icon, 0.125rem to a 0.75rem label
    Btn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'flex-start',
      paddingTop: 8,
    },
    IconBg: {
      height: 24,
      width: 44,
      marginBottom: 2,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 999,
    },
    IconBg__active: {
      backgroundColor: t.tabFloating ? t.accentWeak : undefined,
    },
    Mark: {
      position: 'absolute',
      top: 0,
      width: 24,
      height: 2,
      backgroundColor: t.accent,
    },
    Label: {
      fontSize: 12,
      lineHeight: 17,
      color: t.text3,
    },
    Label__active: {
      color: t.accent,
      fontWeight: '600',
    },
  }),
)

export const Navigation: FC<{
  menu: string
}> = observer(({ menu }) => {
  const css = getCss()
  const ucss = getUnreadCss()
  const t = ctx.theme.t
  return (
    <View style={css.Navigation}>
      {menus().map(m => {
        const active = m.key === menu
        const totalUnreadChat = ctx.chat.unreadCount
        const totalNoticesWebchat = ctx.chat.getNumberWebchatNoti()
        const totalNoticesContact = totalUnreadChat + totalNoticesWebchat
        const showUnreadChat =
          ctx.auth.getCurrentAccount()?.ucEnabled &&
          !!totalNoticesContact &&
          m.key === 'contact' &&
          !active
        return (
          <RnTouchableOpacity
            accessibilityLabel={`${m.key} tab`}
            key={m.key}
            onPress={active ? undefined : m.navFn}
            testID={`${m.key} tab`}
            style={css.Btn}
          >
            {active && t.tabMark && <View style={css.Mark} />}
            <View style={[css.IconBg, active && css.IconBg__active]}>
              <RnIcon
                color={active ? t.accent : t.text3}
                path={m.icon}
                // kawaii: the active icon sits in a 44 x 24 pill with 2 px padding
                size={active && t.tabFloating ? 20 : 24}
              />
              {showUnreadChat && (
                <View style={ucss.Unread}>
                  <RnText style={ucss.UnreadText}>{totalNoticesContact}</RnText>
                </View>
              )}
            </View>
            <RnText style={[css.Label, active && css.Label__active]}>
              {m.label}
            </RnText>
          </RnTouchableOpacity>
        )
      })}
    </View>
  )
})
