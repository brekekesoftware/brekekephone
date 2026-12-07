import { observer } from 'mobx-react'
import type { FC } from 'react'
import { StyleSheet, View } from 'react-native'

import { menus } from '#/components/navigationConfig'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { v } from '#/components/variables'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'

export const getUnreadCss = themed(t =>
  StyleSheet.create({
    UnreadOuter: {
      position: 'absolute',
      top: 4,
      left: 0,
      right: 0,
      alignItems: 'center',
    },
    Unread: {
      left: 15,
      minWidth: 18,
      height: 16,
      paddingHorizontal: 4,
      borderRadius: 999,
      backgroundColor: t.missed,
      justifyContent: 'center',
      overflow: 'hidden',
    },
    UnreadText: {
      fontSize: v.fontSizeSmall - 2,
      lineHeight: v.fontSizeSmall,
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
    Btn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    IconBg: {
      height: 26,
      width: 44,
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
      fontSize: 11,
      lineHeight: 14,
      color: t.text3,
    },
    Label__active: {
      color: t.accent,
      fontWeight: 'bold',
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
                size={22}
              />
            </View>
            <RnText style={[css.Label, active && css.Label__active]}>
              {m.label}
            </RnText>
            {showUnreadChat && (
              <View style={ucss.UnreadOuter}>
                <View style={ucss.Unread}>
                  <RnText style={ucss.UnreadText} bold white center>
                    {totalNoticesContact}
                  </RnText>
                </View>
              </View>
            )}
          </RnTouchableOpacity>
        )
      })}
    </View>
  )
})
