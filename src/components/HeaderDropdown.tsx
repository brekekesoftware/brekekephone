import { observer } from 'mobx-react'
import type { FC } from 'react'
import {
  Animated,
  Dimensions,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'

import { mdiDotsVertical } from '#/assets/icons'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { useSheetBottom } from '#/components/RootView'
import { v } from '#/components/variables'
import { isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { useAnimationOnDidMount } from '#/utils/animation'
import { isStacked, sheetHead } from '#/utils/largeFont'

// the design's ⋮ sheet: grab bar, page title + Cancel, boxed rows, the red one set apart
const getCss = themed(t =>
  StyleSheet.create({
    Root: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      ...v.backdropZindex,
    },
    Backdrop: { backgroundColor: t.bg, opacity: 0.65 },
    Sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      maxHeight: '80%',
      paddingTop: 24,
      paddingHorizontal: 16,
      // A68: the board's 40 holds its 24 home bar; Android's nav bar is that bar
      paddingBottom: isAndroid ? 16 : 40,
      borderTopLeftRadius: t.radiusLg,
      borderTopRightRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      shadowColor: 'black',
      shadowOpacity: 0.3,
      shadowRadius: 17.5,
      shadowOffset: { width: 0, height: 15 },
      elevation: 16,
    },
    Grab: {
      alignSelf: 'center',
      width: 36,
      height: 5,
      borderRadius: 3,
      marginTop: -12,
      // the board sheet has a 4 gap under the grab bar's own 8
      marginBottom: 12,
      backgroundColor: t.lineStrong,
    },
    Head: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
    Title: { flex: 1, color: t.text, fontSize: 20, fontWeight: '700' },
    Cancel: {
      paddingVertical: 8,
      paddingLeft: 8,
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
    },
    Item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 48,
      marginTop: 12,
      paddingLeft: 12,
      paddingRight: 10,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Item__apart: { marginTop: 20 },
    // board app-menu, the one with a row apart: 12 more under its last row
    Items__apart: { paddingBottom: 12 },
    Label: { flex: 1, color: t.text, fontSize: 16, fontWeight: '500' },
    // board contacts-pb-menu: its red row is smaller and bold
    Label__redSmall: { fontSize: 14, fontWeight: '600' },
    // RnIcon is flex: 1 by default and would take half the row
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  }),
)

const css = StyleSheet.create({
  // fills the 44 px box its parent gives it, the dots in the middle
  Btn: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  Square: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

export type HeaderDropdownItem = Partial<{
  // set apart with a bigger gap above (board app-menu: only Sign out)
  apart: boolean
  danger: boolean
  redSmall: boolean
  // a menu with this one item shows as this icon instead of the ⋮
  icon: string
  label: string
  onPress(): void
  primary: boolean
  warning: boolean
}>
export const Dropdown: FC<{
  close(): void
  compact: boolean
  dropdown: HeaderDropdownItem[]
  title?: string
}> = observer(p => {
  const { close, dropdown, title } = p
  const s = getCss()
  const sheetBottom = useSheetBottom()
  const t = ctx.theme.t
  const backdropCss = useAnimationOnDidMount({ opacity: [0, 1] })
  const y = useAnimationOnDidMount({
    translateY: [Dimensions.get('screen').height, 0],
  })
  return (
    <View style={s.Root}>
      <Animated.View style={[StyleSheet.absoluteFill, backdropCss]}>
        <RnTouchableOpacity
          activeOpacity={1}
          onPress={close}
          style={[StyleSheet.absoluteFill, s.Backdrop]}
        />
      </Animated.View>
      <Animated.View style={[s.Sheet, sheetBottom, { transform: [y] }]}>
        <View style={s.Grab} />
        <View style={[s.Head, isStacked() && sheetHead.head]}>
          <RnText
            numberOfLines={1}
            style={[s.Title, isStacked() && sheetHead.title]}
          >
            {title || ''}
          </RnText>
          <RnTouchableOpacity
            onPress={close}
            style={isStacked() && sheetHead.button}
          >
            <RnText style={s.Cancel}>{intl`Cancel`}</RnText>
          </RnTouchableOpacity>
        </View>
        <ScrollView
          contentContainerStyle={dropdown.some(d => d.apart) && s.Items__apart}
        >
          {dropdown.map(
            (
              {
                apart,
                danger,
                icon,
                label,
                onPress,
                primary,
                redSmall,
                warning,
              },
              i,
            ) => {
              const color = danger
                ? t.missed
                : warning
                  ? t.warn
                  : primary
                    ? t.action
                    : undefined
              return (
                <RnTouchableOpacity
                  key={i}
                  onPress={() => {
                    close()
                    onPress?.()
                  }}
                  style={[s.Item, apart && i > 0 && s.Item__apart]}
                >
                  {!!icon && (
                    <RnIcon
                      color={color || t.action}
                      path={icon}
                      size={24}
                      style={s.Icon}
                    />
                  )}
                  <RnText
                    numberOfLines={1}
                    style={[
                      s.Label,
                      !!color && { color },
                      redSmall && s.Label__redSmall,
                    ]}
                  >
                    {label}
                  </RnText>
                </RnTouchableOpacity>
              )
            },
          )}
        </ScrollView>
      </Animated.View>
    </View>
  )
})

// the dots take the theme's action colour like every board nav button (.nav .navbtn);
// a theme colour, so it also shows on a dark app style
export const DropdownBtn: FC<{ onPress(): void }> = observer(({ onPress }) => (
  <RnTouchableOpacity
    accessibilityLabel='More options'
    onPress={onPress}
    testID='More options'
    style={css.Btn}
  >
    <RnIcon path={mdiDotsVertical} color={ctx.theme.t.action} />
  </RnTouchableOpacity>
))

// a ⋮ menu with one item is that item's icon, in the theme's action colour
export const DropdownIconBtn: FC<{ item: HeaderDropdownItem }> = observer(
  ({ item }) => (
    <RnTouchableOpacity
      accessibilityLabel={item.label}
      accessibilityRole='button'
      onPress={item.onPress}
      testID={item.label}
      style={css.Btn}
    >
      {item.icon === mdiDotsVertical ? (
        <RnIcon path={item.icon} color={ctx.theme.t.action} />
      ) : (
        // a one-action icon (Chat: New group) is a 40 px grey square, like
        // the + beside search (design .iconbtn)
        <View
          style={[
            css.Square,
            {
              backgroundColor: ctx.theme.t.surface,
              borderRadius: ctx.theme.t.radius,
            },
          ]}
        >
          <RnIcon path={item.icon || ''} color={ctx.theme.t.action} size={20} />
        </View>
      )}
    </RnTouchableOpacity>
  ),
)
