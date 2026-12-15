import { observer } from 'mobx-react'
import { useState } from 'react'
import {
  Animated,
  Dimensions,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'

import { mdiCheck } from '#/assets/icons'
import { Navigation } from '#/components/HeaderNavigation'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import type { RnPickerOption } from '#/stores/RnPicker'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { useAnimationOnDidMount } from '#/utils/animation'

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
      maxHeight: '80%',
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
      marginBottom: 8,
      backgroundColor: t.lineStrong,
    },
    Head: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
    Title: { flex: 1, color: t.text, fontSize: 20, fontWeight: '700' },
    Done: {
      paddingVertical: 8,
      paddingLeft: 8,
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
    },
    Help: { color: t.text3, fontSize: 14, lineHeight: 20, marginBottom: 4 },
    Seg: { marginTop: 8, marginHorizontal: -16 },
    Option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 48,
      borderBottomWidth: 1,
      borderColor: t.line,
    },
    OptionLast: { borderBottomWidth: 0 },
    Label: { flex: 1, color: t.text, fontSize: 16 },
    LabelPicked: { color: t.action, fontWeight: '600' },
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
  const isPicked = (k: string | number) => `${selectedKey}` === `${k}`
  const pick = (k: string | number) => {
    p.onSelect(k)
    setSelectedKey(k)
    // a confirm picker (ringtone) waits for Save; a segmented one for Done
    !p.onConfirm && !p.segmented && RnPicker.dismiss()
  }
  const onConfirm = () => {
    p.onConfirm?.(selectedKey)
    RnPicker.dismiss()
  }
  const hasHead = !!p.title || !!p.onConfirm || !!p.segmented
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, backdropCss]}>
        <RnTouchableOpacity
          onPress={RnPicker.dismiss}
          style={[StyleSheet.absoluteFill, css.Backdrop]}
        />
      </Animated.View>
      <Animated.View style={[css.Sheet, { transform: [y] }]}>
        <View style={css.Grab} />
        {hasHead && (
          <View style={css.Head}>
            <RnText style={css.Title}>{p.title || ''}</RnText>
            <RnTouchableOpacity
              onPress={p.onConfirm ? onConfirm : RnPicker.dismiss}
            >
              <RnText style={css.Done}>
                {p.onConfirm ? p.confirmLabel || intl`Save` : intl`Done`}
              </RnText>
            </RnTouchableOpacity>
          </View>
        )}
        {!!p.help && <RnText style={css.Help}>{p.help}</RnText>}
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
          <ScrollView>
            {p.options.map((o, i) => {
              const picked = p.selectedKey !== undefined && isPicked(o.key)
              return (
                <RnTouchableOpacity
                  key={i}
                  onPress={() => pick(o.key)}
                  style={[
                    css.Option,
                    i + 1 === p.options.length && css.OptionLast,
                  ]}
                >
                  {!!o.icon && (
                    <RnIcon
                      color={t.text2}
                      path={o.icon}
                      size={22}
                      style={css.Icon}
                    />
                  )}
                  <RnText
                    numberOfLines={1}
                    style={[css.Label, picked && css.LabelPicked]}
                  >
                    {o.label}
                  </RnText>
                  {picked && (
                    <RnIcon
                      color={t.action}
                      path={mdiCheck}
                      size={22}
                      style={css.Icon}
                    />
                  )}
                </RnTouchableOpacity>
              )
            })}
          </ScrollView>
        )}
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
