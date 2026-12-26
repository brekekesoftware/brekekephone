import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Dimensions, ScrollView, StyleSheet, View } from 'react-native'

import { getSubMenus, getTabs } from '#/components/navigationConfig'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { isAndroid, isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { tall, useLargeFont } from '#/utils/largeFont'
import { tabCap, tabColumns } from '#/utils/largeFontRules'
import { segFit } from '#/utils/segWidths'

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
      // equal parts (web reads flex: 1 as basis auto: a long word took more).
      // grow/shrink, not flex: 1: on iOS/Android Yoga turns flex: 1 with basis
      // 'auto' into basis 0, so a by-content 'auto' basis was dropped and the 4
      // Contacts tabs were cut ('Colleagu...')
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      height: 32,
      flexDirection: 'row',
      gap: 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: Math.max(t.radius - 2, 0),
    },
    // 3 or 4 parts (My status, Contacts): equal parts like the design's .seg (flex: 1); a part
    // whose word + count does not fit keeps its measured width, so
    // 'Webチャット 1' is not cut and the other parts share the rest (segWidths)
    Measure: {
      position: 'absolute',
      opacity: 0,
      flexDirection: 'row',
      gap: 4,
      // no side padding: the design's .seg button has none, so CSS only keeps
      // a part wider when its bare word does not fit (min-width: auto)
      paddingHorizontal: 0,
    },
    MeasureRow: {
      position: 'absolute',
      left: 0,
      top: 0,
      width: 2000,
      flexDirection: 'row',
    },
    BtnWithScroll: {
      flexBasis: 'auto',
      paddingHorizontal: 10,
      maxWidth: 160,
      minWidth: 100,
    },
    Navigation__wrap: { flexWrap: 'wrap' },
    // word and count go to the next line together with their part
    Btn__large: { flexWrap: 'wrap', paddingHorizontal: 2, columnGap: 8 },
    Btn__active: {
      backgroundColor: t.bg,
      shadowColor: 'black',
      shadowOpacity: 0.12,
      // the board's 3px blur: an iOS radius is half of a CSS blur
      shadowRadius: 1.5,
      shadowOffset: { width: 0, height: 1 },
      elevation: 1,
    },
    Text: {
      fontSize: 14,
      fontWeight: '400',
      color: t.text2,
      // A68: Android draws a centred 14 px line 1.3 pt under the design's
      ...(isAndroid ? { top: -1.3 } : null),
    },
    Text__active: {
      color: t.text,
      fontWeight: '600',
    },
    Count: {
      fontSize: 12,
      fontWeight: '400',
      color: t.text3,
    },
  }),
)

export type SegmentItem = {
  key: string
  label: string
  count?: number
  active: boolean
  onPress(): void
}

type NavigationProps = {
  menu: string
  subMenu: string
  isTab?: boolean
  items?: SegmentItem[]
}

const getNavigationTabs = (p: NavigationProps) =>
  p.items
    ? p.items.map(i => ({ ...i, navFn: i.onPress }))
    : !p.menu
      ? []
      : (p.isTab ? getTabs(p.menu) : getSubMenus(p.menu)).map(s => ({
          ...s,
          count: undefined as number | undefined,
          active: s.key === p.subMenu,
        }))

export const isNavigationShown = (p: NavigationProps) =>
  getNavigationTabs(p).length > 1

export const Navigation: FC<NavigationProps> = observer(p => {
  const { menu, subMenu, isTab } = p
  const tabs = getNavigationTabs(p)
  const css = getCss()

  const needScroll = !isTab && tabs.length > 4
  const Container = needScroll ? ScrollView : View

  // natural width of each part (word + count, no sides like .seg), measured off screen
  const [natural, setNatural] = useState<Record<string, number>>({})
  const [inner, setInner] = useState(0)
  const { large, scale } = useLargeFont()
  // with a large font the words keep their size and the parts that do not fit
  // in one row go to two rows (or one part per row)
  const columns =
    large && !needScroll && inner > 0
      ? tabColumns(
          inner,
          tabs.map(t => natural[t.key] || 0),
        )
      : 0
  const measured = tabs.length >= 3 || large
  const fit =
    !large && tabs.length >= 3 && !needScroll
      ? segFit(
          inner,
          tabs.map(t => natural[t.key]),
          scale,
        )
      : undefined
  const widths = fit?.widths
  const maxScale = isWeb
    ? undefined
    : large
      ? tabCap(
          inner,
          tabs.map(t => natural[t.key] || 0),
          columns,
          scale,
        )
      : fit?.maxScale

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

  if (tabs.length < 2) {
    return null
  }
  return (
    <Container
      style={[css.Navigation, columns > 0 && css.Navigation__wrap]}
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ flexGrow: 1 }}
      onLayout={e => setInner(e.nativeEvent.layout.width - 4)}
    >
      {tabs.map((s, idx) => {
        const active = s.active
        // unread chats show as the quiet count after the word, like the
        // design's 'Missed 12' (.seg .n), not a red badge over the word
        const count =
          s.key === 'chat'
            ? ctx.chat.unreadCount || undefined
            : s.key === 'webchat'
              ? ctx.chat.getNumberWebchatNoti() || undefined
              : s.count

        return (
          <RnTouchableOpacity
            key={s.key}
            onPress={active ? undefined : s.navFn}
            onLayout={event => handleTabLayout(s.key, event)}
            style={[
              css.Btn,
              tall(32, 4),
              large && css.Btn__large,
              columns > 0 && {
                width: Math.floor(inner / columns),
                flexGrow: 0,
                flexShrink: 0,
                flexBasis: 'auto',
              },
              widths && {
                width: widths[idx],
                flexGrow: 0,
                flexShrink: 0,
                flexBasis: 'auto',
              },
              needScroll && css.BtnWithScroll,
              active && css.Btn__active,
            ]}
          >
            <RnText
              // a shrink made in a narrower part does not stay in a wider one
              key={columns}
              numberOfLines={1}
              ellipsizeMode='tail'
              maxFontSizeMultiplier={maxScale}
              style={[css.Text, active && css.Text__active]}
            >
              {s.label}
            </RnText>
            {count !== undefined && (
              <RnText maxFontSizeMultiplier={maxScale} style={css.Count}>
                {count}
              </RnText>
            )}
          </RnTouchableOpacity>
        )
      })}
      {measured && !needScroll && (
        <View pointerEvents='none' style={css.MeasureRow}>
          {tabs.map(s => {
            const count =
              s.key === 'chat'
                ? ctx.chat.unreadCount || undefined
                : s.key === 'webchat'
                  ? ctx.chat.getNumberWebchatNoti() || undefined
                  : s.count
            return (
              <View
                key={s.key}
                style={css.Measure}
                onLayout={e => {
                  const w = Math.ceil(e.nativeEvent.layout.width)
                  if (natural[s.key] !== w) {
                    setNatural(n => ({ ...n, [s.key]: w }))
                  }
                }}
              >
                <RnText style={[css.Text, css.Text__active]}>{s.label}</RnText>
                {count !== undefined && (
                  <RnText style={css.Count}>{count}</RnText>
                )}
              </View>
            )
          })}
        </View>
      )}
    </Container>
  )
})
