import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useCallback, useEffect, useRef } from 'react'
import type { ViewStyle } from 'react-native'
import { Dimensions, ScrollView, StyleSheet, View } from 'react-native'

import { getUnreadCss } from '#/components/FooterNavigation'
import { getSubMenus, getTabs } from '#/components/navigationConfig'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'

const getCss = themed(t =>
  StyleSheet.create({
    Navigation: {
      flexDirection: 'row',
      alignSelf: 'stretch',
      marginHorizontal: 16,
      padding: 2,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Btn: {
      flex: 1,
      paddingVertical: 6,
      alignItems: 'center',
      borderRadius: Math.max(t.radius - 2, 0),
    },
    BtnWithScroll: {
      paddingHorizontal: 10,
      maxWidth: 160,
      minWidth: 100,
    },
    Btn__active: {
      backgroundColor: t.bg,
      shadowColor: 'black',
      shadowOpacity: 0.08,
      shadowRadius: 2,
      shadowOffset: { width: 0, height: 1 },
      elevation: 1,
    },
    Text: {
      color: t.text2,
    },
    Text__active: {
      color: t.text,
      fontWeight: 'bold',
    },
    Unread: {
      top: -5,
      left: 25,
    },
    ml: {
      left: 35,
      width: 20,
    },
  }),
)

export const Navigation: FC<{
  menu: string
  subMenu: string
  isTab?: boolean
}> = observer(p => {
  const { menu, subMenu, isTab } = p
  const tabs = isTab ? getTabs(menu) : getSubMenus(menu)
  const css = getCss()
  const fcss = getUnreadCss()

  const renderIconNotices = useCallback(
    (totalNotice: number, style?: ViewStyle) => (
      <View style={fcss.UnreadOuter}>
        <View style={[fcss.Unread, css.Unread, style]}>
          <RnText style={fcss.UnreadText} bold white center>
            {totalNotice}
          </RnText>
        </View>
      </View>
    ),
    [css, fcss],
  )
  const needScroll = !isTab && tabs.length > 4
  const Container = needScroll ? ScrollView : View

  const scrollRef = useRef<ScrollView>(null)
  const tabPositions = useRef<Map<string, { x: number; width: number }>>(
    new Map(),
  )

  const handleTabLayout = useCallback((tabKey: string, event: any) => {
    const { x, width } = event.nativeEvent.layout
    tabPositions.current.set(tabKey, { x, width })
  }, [])

  const scrollToTab = useCallback(() => {
    const tabKey = subMenu || ctx.auth.activeCustomPageId
    if (!tabKey || !(menu === 'settings' && needScroll)) {
      return
    }
    const position = tabPositions.current.get(tabKey)
    if (!position || !scrollRef.current) {
      return
    }

    const screenWidth = Dimensions.get('window').width
    const leftMargin = screenWidth > 600 ? 80 : 60
    const rightZone = screenWidth * 0.25
    let scrollX = Math.max(position.x - leftMargin, 0)
    if (position.x > screenWidth - rightZone) {
      scrollX += screenWidth > 600 ? 120 : 80
    }
    scrollRef.current.scrollTo({ x: scrollX, animated: false })
  }, [menu, needScroll, subMenu])

  useEffect(() => {
    if (ctx.auth.activeCustomPageId) {
      scrollToTab()
    }
  }, [scrollToTab])

  return (
    <Container
      style={css.Navigation}
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      {tabs.map((s, idx) => {
        const active = s.key === subMenu
        const totalUnreadChat = ctx.chat.unreadCount
        const totalNoticesWebchat = ctx.chat.getNumberWebchatNoti()

        return (
          <RnTouchableOpacity
            key={s.key}
            onPress={active ? undefined : s.navFn}
            onLayout={event => handleTabLayout(s.key, event)}
            style={[
              css.Btn,
              needScroll && css.BtnWithScroll,
              active && css.Btn__active,
            ]}
          >
            <RnText
              small
              numberOfLines={1}
              ellipsizeMode='tail'
              style={[css.Text, active && css.Text__active]}
            >
              {s.label}
            </RnText>
            {s.key === 'chat' &&
              !!totalUnreadChat &&
              renderIconNotices(totalUnreadChat)}
            {s.key === 'webchat' &&
              !!totalNoticesWebchat &&
              renderIconNotices(totalNoticesWebchat, css.ml)}
          </RnTouchableOpacity>
        )
      })}
    </Container>
  )
})
