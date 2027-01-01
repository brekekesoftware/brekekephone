import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useContext } from 'react'
import { StyleSheet, View } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'

import { menus } from '#/components/navigationConfig'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isIos } from '#/config'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { fontState, isLarge } from '#/utils/largeFont'
import { maxScale } from '#/utils/largeFontRules'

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

// design .tabs pads 1.5rem under the labels on a frame that holds the home bar
// (base.css:70): on an iPhone the bar runs to the screen edge and its labels
// end 24 pt above it (11 pt over the home bar); 4 pt with no home bar
export const tabUnderLabel = (bottom: number) => Math.max(4, bottom - 10)
// A63: Android's large font made the label (12 / 17) taller than the bar, and
// its g, p, y were cut at the bar's end: the bar and the badge grow with it
// (0 at the normal size, and on iPhone)
export const tabFontExtra = (scale: number, android: boolean) =>
  android ? Math.ceil(17 * Math.max(0, scale - 1)) : 0
// A73: with a large font the labels stop at 1.3 (five in one fixed row) and the
// bar grows by their extra line height on both phones
const fontExtra = () =>
  isLarge()
    ? tabFontExtra(Math.min(fontState.scale, maxScale.tabBar), true)
    : tabFontExtra(fontState.scale, !isIos)

// Android: the nav bar is under the bar and stands for the board's home bar
// area, so the labels end right over it like on the board (52, not 56)
const barHeight = (reach: number) => (isIos ? 52 + tabUnderLabel(reach) : 52)
// reach: how far the bar goes under the home bar (0 on Android: its nav bar
// buttons would cover the labels; 0 for the floating pill theme)
export const useTabBarBottom = () => {
  const bottom = useContext(SafeAreaInsetsContext)?.bottom || 0
  const reach = isIos && !ctx.theme.t.tabFloating ? bottom : 0
  return { reach, height: barHeight(reach) + fontExtra() }
}

export const Navigation: FC<{
  menu: string
  // set by Footer when the bar runs under the home bar
  height?: number
}> = observer(({ menu, height }) => {
  const css = getCss()
  const ucss = getUnreadCss()
  const t = ctx.theme.t
  const extra = fontExtra()
  return (
    <View style={[css.Navigation, { height: height || 56 + extra }]}>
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
                <View
                  style={[
                    ucss.Unread,
                    !!extra && {
                      minWidth: 22 + extra,
                      height: 22 + extra,
                      borderRadius: (22 + extra) / 2,
                    },
                  ]}
                >
                  {/* board app-tab-badge-many: caps at 99+ */}
                  <RnText
                    maxFontSizeMultiplier={
                      isLarge() ? maxScale.tabBar : undefined
                    }
                    style={ucss.UnreadText}
                  >
                    {totalNoticesContact > 99 ? '99+' : totalNoticesContact}
                  </RnText>
                </View>
              )}
            </View>
            <RnText
              maxFontSizeMultiplier={isLarge() ? maxScale.tabBar : undefined}
              style={[css.Label, active && css.Label__active]}
            >
              {m.label}
            </RnText>
          </RnTouchableOpacity>
        )
      })}
    </View>
  )
})
