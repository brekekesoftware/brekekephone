import { observer } from 'mobx-react'
import type { ReactNode } from 'react'
import { PixelRatio, StyleSheet, View } from 'react-native'

import { mdiChevronRight } from '#/assets/icons'
import { RnIcon, RnSwitch, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { isAndroid, isIos } from '#/config'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { isLarge, useLargeFont } from '#/utils/largeFont'

// the design's settings row (.setrow) and section title (.sect)
const getCss = themed(t =>
  StyleSheet.create({
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      // large font: room above and below the text of a row that grew
      ...(isLarge() ? { paddingVertical: 10 } : null),
      marginTop: 12,
      marginHorizontal: 16,
      paddingLeft: 12,
      paddingRight: 10,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Label: {
      flex: 1,
      // a cut title keeps one letter less than on the design without this: the
      // chevron has blank space at its left, the value keeps its place
      marginRight: isAndroid ? 1 : -3,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '500',
    },
    // above a small line the label sits in a column: flex: 1 there means
    // height basis 0 and iOS cut the title at its bottom
    // Android draws the title of a two-line row 0.7 pt low and its small line
    // 0.6: moved, not a margin, so a row with three lines keeps its height
    // (an own top, even 0, switches RnText's iPhone baseline shift off)
    // A 3x screen rounds the title to the board's place by itself: the same
    // move drew it 1 pt high there (QCon emulator, A69)
    StackLabel: {
      flex: 0,
      ...(isAndroid && PixelRatio.get() < 2.5 ? { top: -0.7 } : null),
    },
    // Android draws the title beside an icon (company pages) 0.7 pt low
    IconLabel: isAndroid ? { top: -0.7 } : {},
    // a plain row's two lines (the permission rows) sit where the boards have them
    PlainStack: { flex: 0 },
    // Android draws the value 1.3 pt low against the title beside it (A68)
    Value: {
      marginLeft: 8,
      color: t.text2,
      fontSize: 14,
      ...(isAndroid ? { top: -0.7 } : null),
    },
    // design .setrow b small: one line under the label
    // design .setrow b + small: no own padding, the 48 px row centres both lines (was 55 px)
    Texts: { flex: 1 },
    // large font: the value goes under its label
    Value__under: { marginLeft: 0, ...(isAndroid ? { top: 0 } : null) },
    Sub: {
      color: t.text3,
      fontSize: 12,
      lineHeight: 17,
      ...(isAndroid ? { top: -0.6 } : null),
    },
    Nested: { marginLeft: 40 },
    // design .switch-row (Debug): a switch row with no card, 0.875rem/600 label,
    // as tall as its switch; .switch-row.in: 0.5rem above, 1rem further in
    // (on iPhone before: 40 pt rows with 16 pt labels, Open debug log 12 pt low)
    Plain: {
      // iPhone build of ce642d41: first row 8 pt high, nested row 4 pt low vs
      // the board (the iOS switch is 31 pt, the board's 28): set by shot
      minHeight: 28,
      // A69: the iPhone's first row sat 5 pt under the board's
      marginTop: isIos ? 11 : 16,
      paddingLeft: 0,
      paddingRight: 0,
      backgroundColor: 'transparent',
    },
    PlainNested: { marginLeft: 32, marginTop: isIos ? 9 : 4 },
    PlainTexts: { paddingVertical: 0 },
    PlainLabel: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
    Switch: { marginTop: 0, marginLeft: 8 },
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginRight: 8 },
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginLeft: 8 },
    // design .sect: Wa Modern rules it like a day header
    Section: {
      marginHorizontal: t.dayRule ? 16 : 0,
      paddingTop: 16,
      paddingHorizontal: t.dayRule ? 0 : 16,
      borderBottomWidth: t.dayRule ? 1 : 0,
      borderColor: t.text,
      paddingBottom: 4,
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Muted: { color: t.text3 },
  }),
)

export const SettingsRow = observer(
  (p: {
    label: string
    onPress?: () => void
    value?: string
    icon?: string
    sub?: string
    // replaces the chevron (a park row's trash button)
    right?: ReactNode
    labelColor?: string
    // design .perm rows: the icon in the action colour
    iconColor?: string
  }) => {
    const css = getCss()
    // with the phone's large font a label wraps: one line cut "AI on this phone"
    const { scale: fontScale, stacked } = useLargeFont()
    const label = (
      <RnText
        singleLine={fontScale <= 1}
        style={[
          css.Label,
          (!!p.sub || stacked) && !!(p.sub || p.value) && css.PlainStack,
          !!p.icon && !p.sub && css.IconLabel,
          !!p.labelColor && { color: p.labelColor },
        ]}
      >
        {p.label}
      </RnText>
    )
    const under = stacked && !!p.value
    const value = !!p.value && (
      <RnText singleLine style={[css.Value, under && css.Value__under]}>
        {p.value}
      </RnText>
    )
    return (
      <RnTouchableOpacity
        disabled={!p.onPress}
        onPress={p.onPress}
        style={css.Row}
      >
        {p.icon && (
          <RnIcon
            color={p.iconColor || css.Muted.color}
            path={p.icon}
            size={24}
            style={css.Icon}
          />
        )}
        {p.sub || under ? (
          <View style={css.Texts}>
            {label}
            {!!p.sub && (
              <RnText style={css.Sub} orphanOk>
                {p.sub}
              </RnText>
            )}
            {under && value}
          </View>
        ) : (
          label
        )}
        {!under && value}
        {p.right !== undefined
          ? p.right
          : !!p.onPress && (
              <RnIcon
                color={css.Muted.color}
                path={mdiChevronRight}
                size={24}
                style={css.Chevron}
              />
            )}
      </RnTouchableOpacity>
    )
  },
)

// design .setrow with a .switch: the label says what it is, the small line what it does
export const SettingsSwitchRow = observer(
  (p: {
    label: string
    sub?: string
    on: boolean
    onChange(on: boolean): void
    disabled?: boolean
    nested?: boolean
    plain?: boolean
    busy?: boolean
  }) => {
    const css = getCss()
    return (
      <RnTouchableOpacity
        disabled={p.disabled || p.busy}
        onPress={() => p.onChange(!p.on)}
        style={[
          css.Row,
          p.plain && css.Plain,
          p.nested && (p.plain ? css.PlainNested : css.Nested),
        ]}
      >
        <View style={[css.Texts, p.plain && css.PlainTexts]}>
          <RnText
            style={[
              css.Label,
              // in a column flex: 1 would draw a lone title at the top of its row
              p.sub ? css.StackLabel : !p.plain && css.PlainStack,
              p.plain && css.PlainLabel,
            ]}
          >
            {p.label}
          </RnText>
          {!!p.sub && (
            <RnText style={css.Sub} orphanOk>
              {p.sub}
            </RnText>
          )}
        </View>
        {p.busy ? (
          <ActivityIndicator
            size='small'
            color={ctx.theme.t.action}
            style={css.Switch}
          />
        ) : (
          <RnSwitch enabled={p.on} disabled={p.disabled} style={css.Switch} />
        )}
      </RnTouchableOpacity>
    )
  },
)

export const SettingsSection = observer((p: { title: string }) => (
  <RnText subTitle style={getCss().Section}>
    {p.title}
  </RnText>
))
