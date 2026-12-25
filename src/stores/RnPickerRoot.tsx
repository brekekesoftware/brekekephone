import { observer } from 'mobx-react'
import { useEffect, useState } from 'react'
import {
  Animated,
  Dimensions,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import LinearGradient from 'react-native-linear-gradient'

import { mdiCheck, mdiPlus } from '#/assets/icons'
import { Navigation } from '#/components/HeaderNavigation'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { useSheetBottom } from '#/components/RootView'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import type { RnPickerOption } from '#/stores/RnPicker'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { useAnimationOnDidMount } from '#/utils/animation'
import { isLarge } from '#/utils/largeFont'

// 'hsl(h, s, l)' -> the same colour fully clear (a plain 'transparent' fades through grey on iOS)
export const transparentOf = (c: string) =>
  /^hsl\(/.test(c) ? c.replace(/^hsl\((.*)\)$/, 'hsla($1, 0)') : 'transparent'

// the design's bottom sheet (like My status): grab bar, title + Done/Save,
// rows with a check on the picked one; 2-3 choices are a segmented button
const getCss = themed(t =>
  StyleSheet.create({
    Backdrop: { backgroundColor: t.bg, opacity: 0.65 },
    Sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      // large font: more of the screen for the longer rows
      maxHeight: isLarge() ? '92%' : '80%',
      paddingTop: 24,
      paddingHorizontal: 16,
      paddingBottom: 40,
      borderTopLeftRadius: t.radiusLg,
      borderTopRightRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      shadowColor: 'black',
      shadowOpacity: 0.3,
      shadowRadius: 35,
      shadowOffset: { width: 0, height: 15 },
      elevation: 16,
    },
    Grab: {
      alignSelf: 'center',
      width: 36,
      height: 5,
      borderRadius: 3,
      marginTop: -12,
      // design: .grab margin-bottom 8 + the .sheet gap 4
      marginBottom: 12,
      backgroundColor: t.lineStrong,
    },
    Head: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
    // large font: the title keeps its width, the button goes under it when both
    // do not fit in one row
    Head__large: { flexWrap: 'wrap', columnGap: 8 },
    // flex 0: the Title's flex: 1 would make its basis 0 and never let it wrap
    Title__large: { flex: 0, flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
    Done__large: { marginLeft: 'auto' },
    Title: {
      flex: 1,
      color: t.text,
      fontSize: 20,
      fontWeight: '700',
    },
    Done: {
      paddingVertical: 8,
      paddingLeft: 8,
      // design: the button line is 22.4 pt, so the head is 38 pt tall
      lineHeight: 22,
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
    },
    // design .sheet > .help: 0.75rem/1.5, 8 pt under the last row (measured on
    // account-phone-pick; 12 put it 4 pt low on iPhone), level with the rows'
    // left edge (before: 14 pt, 12 pt in, broke on 2 lines)
    Help: {
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 8,
    },
    // design: .seg margin-top 12 (the head's 4 below is the .sheet gap)
    Seg: { marginTop: 12, marginHorizontal: -16 },
    // design: each row is a grey card (like the ⋮ menu sheet), no lines
    Option: {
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
    OptionApart: { marginTop: 20 },
    // design (ringtone sheet, settings.html .sheet .opts .setrow): rows 8 apart,
    // the 'Add an mp3' row is an outline with no fill
    OptionTight: { marginTop: 8 },
    OptionAdd: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    // board app-sheet-long: the rows scroll between the fixed head and the Add row
    Rows: { flexGrow: 0, flexShrink: 1 },
    // board app-sheet-long (app.html .sheet.long .scroll mask): the last 40 pt of the rows
    // fade while more rows are below, so the list reads as cut, not ended
    Fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 40 },
    Foot: {
      marginTop: 12,
      borderTopWidth: 1,
      borderTopColor: t.line,
      paddingTop: 4,
    },
    Label: { flex: 1, color: t.text, fontSize: 16, fontWeight: '500' },
    LabelStrong: { fontWeight: '600' },
    Texts: { flex: 1, paddingVertical: 8 },
    Sub: { color: t.text3, fontSize: 12, lineHeight: 17 },
    // design .setrow span: a small word on the right (copy sheet: Work, Mobile)
    Aside: { color: t.text2, fontSize: 14 },
    // RnIcon is flex: 1 by default and would take half the row
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    Cancel: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 48,
      marginTop: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    CancelText: { color: t.text, fontSize: 16, fontWeight: '600' },
  }),
)

const RnPickerR = observer((p: RnPickerOption) => {
  const css = getCss()
  const sheetBottom = useSheetBottom()
  const t = ctx.theme.t
  const [selectedKey, setSelectedKey] = useState<string | number>(
    p.selectedKey || '',
  )
  const backdropCss = useAnimationOnDidMount({
    opacity: [0, 1],
  })
  const y = useAnimationOnDidMount({
    translateY: [Dimensions.get('screen').height, 0],
  })
  // RnPicker.update can tick a new row (ringtone added: board account-ringtone-error)
  useEffect(() => {
    if (p.selectedKey !== undefined) {
      setSelectedKey(p.selectedKey)
    }
  }, [p.selectedKey])
  const [rowsH, setRowsH] = useState(0)
  const [contentH, setContentH] = useState(0)
  const [scrollY, setScrollY] = useState(0)
  const moreBelow = rowsH > 0 && contentH - rowsH - scrollY > 4
  const isPicked = (k: string | number) => `${selectedKey}` === `${k}`
  const pick = (k: string | number) => {
    p.onSelect(k)
    // the Add row in the foot is an action, not a choice: the tick stays
    const o = p.options.find(x => `${x.key}` === `${k}`)
    if (o && isFoot(o)) {
      return
    }
    setSelectedKey(k)
    // a confirm picker (ringtone) waits for Save; a segmented one for Done
    !p.onConfirm && !p.segmented && RnPicker.dismiss()
  }
  const onConfirm = () => {
    p.onConfirm?.(selectedKey)
    RnPicker.dismiss()
  }
  const hasHead = !!p.title || !!p.onConfirm || !!p.segmented
  // board app-sheet-long: the Add row of a Save sheet (ringtone: Add an mp3) stays in reach
  // at the bottom, not as the last row of a long list
  const isFoot = (o: RnPickerOption['options'][number]) =>
    !!p.onConfirm && o.icon === mdiPlus
  const feet = p.segmented ? [] : p.options.filter(isFoot)
  const renderOption = (o: RnPickerOption['options'][number], i: number) => {
    const picked = p.selectedKey !== undefined && isPicked(o.key)
    // design: a red row sits apart; 'Add an mp3' (+) is teal
    const color = o.danger
      ? t.missed
      : o.icon === mdiPlus
        ? t.action
        : undefined
    return (
      <RnTouchableOpacity
        key={i}
        onPress={() => pick(o.key)}
        style={[
          css.Option,
          o.danger && i > 0 && !o.together && css.OptionApart,
          !!p.onConfirm && css.OptionTight,
          !!p.onConfirm && o.icon === mdiPlus && css.OptionAdd,
        ]}
      >
        {!!o.icon && (
          <RnIcon
            color={color || t.action}
            path={o.icon}
            size={24}
            style={css.Icon}
          />
        )}
        {o.sub ? (
          <View style={css.Texts}>
            <RnText style={css.Label}>{o.label}</RnText>
            <RnText style={css.Sub}>{o.sub}</RnText>
          </View>
        ) : (
          <RnText
            numberOfLines={1}
            style={[
              css.Label,
              !!color && { color },
              !o.danger && !!color && css.LabelStrong,
            ]}
          >
            {o.label}
          </RnText>
        )}
        {!!o.aside && <RnText style={css.Aside}>{o.aside}</RnText>}
        {picked && (
          <RnIcon
            color={t.action}
            path={mdiCheck}
            size={p.onConfirm ? 20 : 22}
            style={css.Icon}
          />
        )}
      </RnTouchableOpacity>
    )
  }
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, backdropCss]}>
        <RnTouchableOpacity
          onPress={RnPicker.dismiss}
          style={[StyleSheet.absoluteFill, css.Backdrop]}
        />
      </Animated.View>
      <Animated.View style={[css.Sheet, sheetBottom, { transform: [y] }]}>
        <View style={css.Grab} />
        {hasHead && (
          <View style={[css.Head, isLarge() && css.Head__large]}>
            <RnText
              style={[css.Title, isLarge() && css.Title__large]}
              numberOfLines={1}
            >
              {p.title || ''}
            </RnText>
            <RnTouchableOpacity
              onPress={p.onConfirm ? onConfirm : RnPicker.dismiss}
              style={isLarge() && css.Done__large}
            >
              <RnText style={css.Done}>
                {p.onConfirm
                  ? p.confirmLabel || intl`Save`
                  : p.cancelLabel || intl`Done`}
              </RnText>
            </RnTouchableOpacity>
          </View>
        )}
        {p.segmented ? (
          <View style={css.Seg}>
            <Navigation
              menu=''
              subMenu=''
              items={p.options.map(o => ({
                key: `${o.key}`,
                label: o.label,
                active: isPicked(o.key),
                onPress: () => pick(o.key),
              }))}
            />
          </View>
        ) : (
          <View style={css.Rows}>
            <ScrollView
              style={css.Rows}
              scrollEventThrottle={32}
              onLayout={e => setRowsH(e.nativeEvent.layout.height)}
              onContentSizeChange={(_, h) => setContentH(h)}
              onScroll={e => setScrollY(e.nativeEvent.contentOffset.y)}
            >
              {p.options.map((o, i) => (isFoot(o) ? null : renderOption(o, i)))}
            </ScrollView>
            {moreBelow && (
              <LinearGradient
                pointerEvents='none'
                colors={[transparentOf(t.cardBg), t.cardBg]}
                style={css.Fade}
              />
            )}
          </View>
        )}
        {feet.length > 0 && (
          <View style={css.Foot}>
            {feet.map(o => renderOption(o, p.options.indexOf(o)))}
          </View>
        )}
        {!!p.help && <RnText style={css.Help}>{p.help}</RnText>}
        {!hasHead && (
          <RnTouchableOpacity onPress={RnPicker.dismiss} style={css.Cancel}>
            <RnText style={css.CancelText}>
              {p.cancelLabel || intl`Cancel`}
            </RnText>
          </RnTouchableOpacity>
        )}
      </Animated.View>
    </View>
  )
})

export const RnPickerRoot = observer(
  () => RnPicker.currentRnPicker && <RnPickerR {...RnPicker.currentRnPicker} />,
)
