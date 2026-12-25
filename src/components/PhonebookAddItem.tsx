import { observer } from 'mobx-react'
import { useState } from 'react'
import {
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'

import { mdiAlert, mdiPlus } from '#/assets/icons'
import {
  RnIcon,
  RnText,
  RnTextInput,
  RnTouchableOpacity,
} from '#/components/Rn'
import { useSheetBottom } from '#/components/RootView'
import { isAndroid } from '#/config'
import type { ItemPBForm, PickerItemOption } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { themed } from '#/stores/themeStore'
import { useAnimationOnDidMount } from '#/utils/animation'
import { isLarge } from '#/utils/largeFont'

// BUG-1220: lift modal above IME on android 15+ where window doesn't shrink
const shouldApplyKbPadding = isAndroid && Number(Platform.Version) >= 35

// design pbAddField: the app's bottom sheet; a tap on a listed field adds it,
//   a new name is typed in and added with Add
const getCss = themed(t =>
  StyleSheet.create({
    Backdrop: { backgroundColor: t.bg, opacity: 0.65 },
    Lift: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    Sheet: {
      maxHeight: Dimensions.get('screen').height * 0.8,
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
    Head: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    Title: {
      flex: 1,
      color: t.text,
      fontSize: 20,
      lineHeight: 28,
      fontWeight: '700',
    },
    // large font: Cancel goes under the title when both do not fit on a line
    Head__large: { flexWrap: 'wrap', columnGap: 8 },
    // flex 0: the Title's flex: 1 would make its basis 0 and never let it wrap
    Title__large: { flex: 0, flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
    Cancel__large: { marginLeft: 'auto' },
    HeadBtn: {
      paddingVertical: 8,
      paddingLeft: 8,
      color: t.action,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
    },
    InRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 12,
    },
    Input: {
      flex: 1,
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: t.radius,
      borderWidth: 1,
      borderColor: t.action,
      backgroundColor: t.bg,
      color: t.text,
      fontSize: 16,
      ...({ outlineWidth: 0 } as object),
    },
    AddWord: {
      paddingVertical: 12,
      paddingLeft: 8,
      paddingRight: 4,
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
    },
    AddWordOff: { color: t.text3 },
    // board contacts-pb-field-exists (.sheet .ferr): red line under the box
    Err: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
      marginHorizontal: 4,
    },
    ErrIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 14, width: 14 },
    ErrText: { flex: 1, marginLeft: 4, color: t.missed, fontSize: 12 },
    List: {
      flexGrow: 0,
      flexShrink: 1,
      marginTop: 16,
      paddingHorizontal: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 44,
    },
    ItemLine: {
      borderTopWidth: 1,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
    },
    ItemText: { flex: 1, color: t.text, fontSize: 16, fontWeight: '500' },
    ItemIcon: { flexGrow: 0 },
  }),
)

const RNPickerInput = observer(
  ({ onSelect, listOption, onForm }: PickerItemOption) => {
    const css = getCss()
    const sheetBottom = useSheetBottom()
    const t = ctx.theme.t
    const [items, updateItems] = useState(listOption)
    const [value, updateValue] = useState('')
    const backdropCss = useAnimationOnDidMount({
      opacity: [0, 1],
    })
    const y = useAnimationOnDidMount({
      translateY: [Dimensions.get('screen').height, 0],
    })
    const innerKbStyle =
      shouldApplyKbPadding && RnKeyboard.isKeyboardShowing
        ? { bottom: RnKeyboard.keyboardHeight }
        : null
    const onChangeText = (txt: string) => {
      if (!txt) {
        updateItems(listOption)
        updateValue(txt.trim())
        return
      }
      const newList = listOption.filter(item =>
        item.label.toLowerCase().startsWith(txt.toLowerCase()),
      )
      updateItems(newList)
      updateValue(txt)
    }
    const typed = value.trim()
    const exists = typed ? onForm?.(typed) : undefined
    const renderItem = (item: ItemPBForm, index: number) => (
      <RnTouchableOpacity
        key={index}
        style={[css.Item, index > 0 && css.ItemLine]}
        onPress={() => onSelect(item.label.trim())}
      >
        <RnText singleLine style={css.ItemText}>
          {item.label}
        </RnText>
        <RnIcon
          path={mdiPlus}
          color={t.action}
          size={20}
          style={css.ItemIcon}
        />
      </RnTouchableOpacity>
    )
    return (
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropCss]}>
          <RnTouchableOpacity
            onPress={ctx.contact.dismissPicker}
            style={[StyleSheet.absoluteFill, css.Backdrop]}
          />
        </Animated.View>
        <KeyboardAvoidingView
          style={[css.Lift, innerKbStyle]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Animated.View style={[css.Sheet, sheetBottom, { transform: [y] }]}>
            <View style={css.Grab} />
            <View style={[css.Head, isLarge() && css.Head__large]}>
              <RnText style={[css.Title, isLarge() && css.Title__large]}>
                {intl`Add field`}
              </RnText>
              <RnTouchableOpacity
                onPress={ctx.contact.dismissPicker}
                style={isLarge() && css.Cancel__large}
              >
                <RnText style={css.HeadBtn}>{intl`Cancel`}</RnText>
              </RnTouchableOpacity>
            </View>
            <View style={css.InRow}>
              <RnTextInput
                keyboardType='default'
                onChangeText={onChangeText}
                placeholder={intl`New field name`}
                placeholderTextColor={t.text3}
                style={css.Input}
                value={value}
              />
              <RnTouchableOpacity
                disabled={!typed || !!exists}
                onPress={() => onSelect(typed)}
              >
                <RnText
                  style={[css.AddWord, (!typed || !!exists) && css.AddWordOff]}
                >
                  {intl`Add`}
                </RnText>
              </RnTouchableOpacity>
            </View>
            {!!exists && (
              <View style={css.Err}>
                <RnIcon
                  path={mdiAlert}
                  size={14}
                  color={css.ErrText.color}
                  style={css.ErrIcon}
                />
                <RnText style={css.ErrText}>
                  {intl`${exists} is already on this entry.`}
                </RnText>
              </View>
            )}
            {!!items?.length && (
              <ScrollView
                style={css.List}
                keyboardShouldPersistTaps='always'
                keyboardDismissMode='on-drag'
              >
                {items.map(renderItem)}
              </ScrollView>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    )
  },
)
export const PhonebookAddItem = observer(
  () =>
    ctx.contact.showPickerItem && (
      <RNPickerInput {...ctx.contact.showPickerItem} />
    ),
)
