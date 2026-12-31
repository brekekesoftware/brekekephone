import { flow, omit } from 'lodash'
import { observer } from 'mobx-react'
import type { ReactElementLike } from 'prop-types'
import type { FC } from 'react'
import { useRef } from 'react'
import type {
  TextInputProps,
  TouchableOpacityProps,
  ViewProps,
} from 'react-native'
import { Keyboard, PixelRatio, Platform, StyleSheet, View } from 'react-native'

import {
  mdiAlert,
  mdiCardsDiamond,
  mdiClose,
  mdiLock,
  mdiPlus,
  mdiUnfoldMoreHorizontal,
} from '#/assets/icons'
import {
  RnIcon,
  RnSwitch,
  RnText,
  RnTextInput,
  RnTouchableOpacity,
} from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { v } from '#/components/variables'
import { isAndroid, isWeb } from '#/config'
import { intl } from '#/stores/intl'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { inputDrop } from '#/utils/inputDrop'
import { isLarge } from '#/utils/largeFont'
import { useStore } from '#/utils/useStore'

export type Park = {
  number: string
  name?: string
}
const css = StyleSheet.create({
  Field: {
    borderBottomWidth: 1,
    borderColor: v.borderBg,
    alignItems: 'stretch',
    marginHorizontal: 15,
    ...Platform.select({
      android: {
        paddingBottom: 2,
      },
    }),
  },
  Field__boxed: {
    marginHorizontal: 16,
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    // both sides by name: css.Field's Android paddingBottom beats paddingVertical
    paddingTop: 8,
    paddingBottom: 8,
    justifyContent: 'center',
    borderBottomWidth: 0,
  },
  Field__focusing: {
    backgroundColor: v.colors.primaryFn(0.5),
  },
  // the fill alone is imperceptible (hoverBg is a 5% darken), and `disabled` has
  // no effect on RN's TextInput, so the real signals are the muted value text and
  // dimmed control applied alongside this
  Field__disabled: {
    backgroundColor: v.hoverBg,
  },
  Field_TextInput__disabled: {
    color: v.subColor,
  },
  // the picker chevron on a disabled row is not pressable, so it fades. safe to
  // use opacity here because it is a single icon with nothing beneath it - see
  // RnSwitch for why the switch uses colours instead
  Field_ControlDisabled: {
    opacity: 0.35,
  },
  Field__group: {
    marginHorizontal: 0,
    marginTop: 15,
    backgroundColor: v.borderBg,
    padding: 15,
  },
  Field__groupMargin: {
    marginTop: 30,
  },
  Field__transparent: {
    borderColor: 'transparent',
    marginHorizontal: 0,
  },
  // one level of indentation, to read as a sub-setting of the row above.
  // padding rather than margin so the row's background (and the disabled fill)
  // extends under the indentation instead of leaving a page-coloured gutter
  Field__nested: {
    paddingLeft: 15,
  },
  // when a description follows, it carries the divider instead of the row
  Field__noBorder: {
    borderBottomWidth: 0,
  },
  Field_Label: {
    paddingTop: 13,
    paddingBottom: 0,
    paddingLeft: 7,
    ...Platform.select({
      android: {
        paddingTop: 3,
      },
      web: {
        // fix form auto fill style on web
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
      },
    }),
  },
  // on web Field_Label is position:absolute with left:0, and an absolutely
  // positioned child resolves against the padding box — so the container's
  // paddingLeft does not move it. compensate there only; on native the label is
  // in normal flow and already inherits the indentation
  Field_Label__nested: {
    ...Platform.select({
      web: {
        paddingLeft: 22,
      },
    }),
  },
  Field_Label__boxed: {
    paddingTop: 0,
    paddingLeft: 0,
    ...Platform.select({
      web: {
        top: 8,
        left: 12,
      },
    }),
  },
  Field_LabelText__boxed: {
    fontSize: 12,
    lineHeight: 17,
    // measured: Android draws this label about 1 pt lower than the board
    ...Platform.select({ android: { top: -1 } }),
  },
  Field_LabelText: {
    color: v.subColor,
    fontWeight: v.fontWeight,
  },
  Field_LabelTextGroup: {},
  Field_ViewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 40,
  },
  Field_Park_TextInput: {
    flex: 1,
    paddingBottom: 3,
    paddingLeft: 7,
    paddingRight: 10,
    // fontWeight: 'bold',
    overflow: 'hidden',
    ...Platform.select({
      android: {
        paddingTop: 0,
        paddingBottom: 0,
        lineHeight: v.lineHeight,
        // should not set height and overflow here
        //    it will cause scroll issue with the input
        // height: g.lineHeight,
      },
      web: {
        // fix form auto fill style on web
        paddingTop: 28,
        width: '100%',
      },
      default: {
        paddingTop: 1,
      },
    }),
  },
  Field_TextInput: {
    width: '100%',
    paddingBottom: 3,
    paddingLeft: 7,
    paddingRight: 40,
    fontWeight: 'bold',
    overflow: 'hidden',
    ...Platform.select({
      android: {
        paddingTop: 0,
        paddingBottom: 0,
        lineHeight: v.lineHeight,
        // should not set height and overflow here
        //    it will cause scroll issue with the input
        // height: g.lineHeight,
      },
      web: {
        // fix form auto fill style on web
        paddingTop: 28,
      },
      default: {
        paddingTop: 1,
      },
    }),
  },
  Field_TextInput__boxed: {
    paddingLeft: 0,
    paddingRight: 0,
    // the board's field is 57.2 high (16.8 + 2 + 22.4 + 16); the input's own line
    // is 22, so the iPhone's was half a point short and four fields added up
    paddingBottom: Platform.OS === 'ios' ? 0.5 : 0,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: 'normal',
    ...Platform.select({
      web: {
        paddingTop: 19,
      },
      default: {
        paddingTop: 2,
      },
    }),
    ...inputDrop,
  },
  Field_Switch: {
    position: 'absolute',
    top: Platform.OS === 'android' ? 12 : 22,
    right: 11,
  },
  Field_Btn: {
    position: 'absolute',
    top: 11,
    right: 5,
    width: 40,
    height: 30,
    borderRadius: v.borderRadius,
  },
  Field_Btn__create: {
    backgroundColor: v.colors.primaryFn(0.5),
  },
  Field_Btn__remove: {
    backgroundColor: v.colors.dangerFn(0.5),
  },
  Field_Icon: {
    position: 'absolute',
    top: 15,
    right: 15,
  },
  Field_Description: {
    // margin 15 keeps the divider aligned with every other row, +7 padding keeps
    // the text aligned under the label
    marginLeft: 15,
    marginRight: 15,
    paddingLeft: 7,
    marginTop: 2,
    paddingBottom: 6,
    color: v.subColor,
    // the row above sets Field__noBorder and hands the divider to us, so the row
    // and its description read as one block
    borderBottomWidth: 1,
    borderColor: v.borderBg,
  },
  // 7 (base) + 15 (one indent level) so the text lines up with the nested row's
  // label. padding rather than margin, so the fill covers the indentation
  Field_Description__nested: {
    paddingLeft: 22,
  },
  // the description sits outside the row container, so it has to repeat the
  // disabled fill or a greyed row would sit above an unfilled description
  Field_Description__disabled: {
    backgroundColor: v.hoverBg,
  },
  Field_Error: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  Field_ErrorInner: {
    alignSelf: 'flex-start',
    marginVertical: 2,
    marginHorizontal: 15,
    paddingVertical: 2,
    paddingHorizontal: 10,
    backgroundColor: v.colors.danger,
    borderRadius: v.borderRadius,
  },
  Field_ErrorIcon: {
    position: 'absolute',
    top: -8,
    left: 2,
  },
  Field_ErrorLabel: {
    color: v.revColor,
  },
  Loading: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'black',
    opacity: 0.3,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
})

const noop = () => {}

const getThemeCss = themed(t =>
  StyleSheet.create({
    Field: { borderColor: t.line },
    Boxed: { backgroundColor: t.surface, borderRadius: t.radius },
    // design .field.active (board app-keyboard): the same fill, a 1 px action edge
    BoxedFocus: {
      paddingHorizontal: 11,
      paddingTop: 7,
      paddingBottom: 7,
      borderWidth: 1,
      borderBottomWidth: 1,
      borderColor: t.action,
    },
    // design .field.bad: a 1 px red edge, the padding gives the px back
    BoxedBad: {
      paddingHorizontal: 11,
      paddingTop: 7,
      paddingBottom: 7,
      borderWidth: 1,
      borderBottomWidth: 1,
      borderColor: t.missed,
    },
    // design .field.locked: same fill, value in grey, a lock at the right
    LockedText: { color: t.text2 },
    Lock: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: 12,
      justifyContent: 'center',
    },
    Err: {
      flexDirection: 'row',
      alignItems: 'center',
      // the board's 1.4 line; Android's whole-pixel text line is a little less
      minHeight: 16.8,
      marginTop: 6,
      marginHorizontal: 28,
    },
    // design .ferr svg: 14 pt, next to the words (RnIcon has flex: 1; on
    // iPhone the icon took half the row and pushed the words to the middle)
    // measured: Android draws the icon about 0.7 pt higher and the words 0.6 pt
    // lower than the board, so the two no longer sat on one line
    ErrIcon: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 14,
      width: 14,
      // measured beside the boards: down a third of a point on iPhone
      ...(isAndroid ? { top: 0.7 } : { transform: [{ translateY: 1 / 3 }] }),
    },
    ErrText: {
      flex: 1,
      marginLeft: 4,
      color: t.missed,
      fontSize: 12,
      // a transform, not top: an own top would switch RnText's iPhone shift off
      ...(isAndroid ? { top: -0.6 } : { transform: [{ translateY: -2 / 3 }] }),
    },
    Muted: { color: t.text3 },
    Group: { backgroundColor: t.bg },
    GroupText: { color: t.text3, fontWeight: '600', letterSpacing: 0.5 },
    LabelText: { color: t.text3 },
    TextInput: { color: t.text },
  }),
)

// A68: an empty Android one-line field took its own height (73 and 51 pt where
// the board's .field is 55): give the value the board's line, 1.4 x 16, grown
// with the phone's font size (RnTextInput then centres it in that height)
const ceilPx = (pt: number) =>
  Math.ceil(pt * PixelRatio.get()) / PixelRatio.get()
// large font: an empty field took two lines, so it has a height there too, with
// room for the font's own line (1.45 x 16)
const boxedLine = () =>
  isAndroid
    ? {
        // whole pixels, rounded up: at 1.875 px per pt the parts lost 1.5 pt
        height: ceilPx((isLarge() ? 24 : 22.4) * PixelRatio.getFontScale()),
        lineHeight: undefined,
        // the board's gap under the label: a fixed height drops the padding
        marginTop: ceilPx(2),
      }
    : null

export const Field: FC<
  Partial<{
    isGroup: boolean
    hasMargin: boolean
    label: string
    onCreateBtnPress(): void
    onValueChange: Function
    createBtnStyle: TouchableOpacityProps['style']
    createBtnIcon: string
    createBtnIconStyle: ViewProps['style']
    removeBtnStyle: TouchableOpacityProps['style']
    removeBtnIcon: string
    removeBtnIconStyle: ViewProps['style']
    onRemoveBtnPress(): void
    type: 'Switch' | 'RnPicker' | 'PARK'
    valueRender: Function
    value: string | boolean | Park
    textInputStyle?: TextInputProps['style']
    options: {
      key: string
      label: string
    }[]
    icon: string
    onBlur(): void
    onFocus(): void
    onSubmitEditing(): void
    style: TextInputProps['style']
    disabled: boolean
    inputElement: ReactElementLike | null
    onTouchPress(): void
    transparent: boolean
    secureTextEntry: boolean
    iconRender: Function
    // explanatory text rendered under the row, outside the absolutely
    // positioned label/input area so it can wrap to multiple lines
    description: string
    placeholder: string
    // indents the row so it reads as a sub-setting of the row above it
    nested: boolean
    boxed: boolean
    error: string
    loading: boolean
    horizontalInput: string[]
    maxLength?: number
    onRnPickerConfirm(value: string): void
    onRnPickerDismiss(): void
    confirmRnPickerLabel: string
  }>
> = observer(({ ...props }) => {
  // handle enable/disable input Park
  const disablePark = props.type === 'PARK' && props.disabled

  const $0 = useStore(() => ({
    observable: {
      isFocusing: false,
      isParkNameFocusing: false,
      park: {
        number: '',
        name: '',
      },
    },
  }))
  const $ = $0 as typeof $0 & {
    isFocusing: boolean
    isParkNameFocusing: boolean
    park: Park
  }
  const inputRef = useRef<HTMLInputElement>(null)
  const inputRefName = useRef<HTMLInputElement>(null)
  const isGroup = props.isGroup
  const tcss = getThemeCss()
  // https://react.dev/warnings/invalid-hook-call-warning
  if (isGroup) {
    return (
      <View
        style={[
          css.Field,
          tcss.Field,
          css.Field__group,
          tcss.Group,
          props.hasMargin && css.Field__groupMargin,
        ]}
      >
        <RnText small style={[css.Field_LabelTextGroup, tcss.GroupText]}>
          {props.label}
        </RnText>
      </View>
    )
  }

  if (!inputRef.current && $.isFocusing) {
    $.set('isFocusing', false)
  }
  if (!inputRefName.current && $.isParkNameFocusing) {
    $.set('isParkNameFocusing', false)
  }

  if (props.onCreateBtnPress) {
    Object.assign(props, {
      iconRender: () => (
        <RnTouchableOpacity
          onPress={props.onCreateBtnPress}
          style={[css.Field_Btn, css.Field_Btn__create, props.createBtnStyle]}
          disabled={props.disabled}
        >
          <RnIcon
            color={v.colors.primary}
            path={props.createBtnIcon || mdiPlus}
            size={18}
            style={props.createBtnIconStyle}
          />
        </RnTouchableOpacity>
      ),
    })
  }
  if (props.onRemoveBtnPress) {
    Object.assign(props, {
      iconRender: () => (
        <RnTouchableOpacity
          onPress={props.onRemoveBtnPress}
          style={[css.Field_Btn, css.Field_Btn__remove, props.removeBtnStyle]}
        >
          <RnIcon
            color={v.colors.danger}
            path={props.removeBtnIcon || mdiClose}
            size={15}
            style={props.removeBtnIconStyle}
          />
        </RnTouchableOpacity>
      ),
    })
  }
  const renderPark = () => {
    const value = props.value as Park
    const onChangeName = (name: string) => {
      const newPark = { ...$.park, name }
      $.set('park', newPark)
      props.onValueChange?.(newPark)
    }
    const onChangeNumber = (number: string) => {
      number = number.replace(/[^\x00-\x7F]/g, '')
      const newPark = { ...$.park, number }
      $.set('park', newPark)
      props.onValueChange?.(newPark)
    }
    return (
      <View style={css.Field_ViewRow}>
        <RnTextInput
          ref={inputRef}
          {...omit(props, [
            'type',
            'label',
            'valueRender',
            'icon',
            'iconRender',
            'onValueChange',
            'onCreateBtnPress',
            'createBtnIcon',
            'onRemoveBtnPress',
            'removeBtnIcon',
            'disabled',
            'description',
            'nested',
            'error',
          ])}
          placeholder={intl`park number`}
          placeholderTextColor='grey'
          onBlur={() => {
            if (isWeb) {
              $.set('isFocusing', false)
            }
          }}
          onChangeText={txt => onChangeNumber(txt)}
          onFocus={() => {
            if (!isWeb) {
              $.set('isParkNameFocusing', false)
            }
            $.set('isFocusing', true)
          }}
          style={[css.Field_Park_TextInput, props.style]}
          value={value.number as string}
        />
        <RnTextInput
          ref={inputRefName}
          {...omit(props, [
            'type',
            'label',
            'valueRender',
            'icon',
            'iconRender',
            'onValueChange',
            'onCreateBtnPress',
            'createBtnIcon',
            'onRemoveBtnPress',
            'removeBtnIcon',
            'disabled',
            'description',
            'nested',
            'error',
          ])}
          placeholder={intl`label`}
          placeholderTextColor='grey'
          onBlur={() => {
            if (isWeb) {
              $.set('isParkNameFocusing', false)
            }
          }}
          onChangeText={txt => onChangeName(txt)}
          onFocus={() => {
            if (!isWeb) {
              $.set('isFocusing', false)
            }
            $.set('isParkNameFocusing', true)
          }}
          style={[css.Field_Park_TextInput, props.style]}
          value={value.name as string}
        />
      </View>
    )
  }
  if (props.onValueChange) {
    if (props.type === 'Switch') {
      Object.assign(props, {
        valueRender:
          props.valueRender ||
          ((e: boolean) => (e ? intl`Enabled` : intl`Disabled`)),
        iconRender: (e: boolean) => (
          <RnSwitch
            enabled={e}
            disabled={props.disabled}
            style={css.Field_Switch}
          />
        ),
        onTouchPress: () => {
          props.onValueChange?.(!props.value)
          Keyboard.dismiss()
        },
      })
    } else if (props.type === 'RnPicker') {
      Object.assign(props, {
        valueRender: (k: string) =>
          props.options?.find(o => o.key === k)?.label || k,
        onTouchPress: () => {
          RnPicker.open({
            options: props.options || [],
            selectedKey: props.value as string,
            onSelect: props.onValueChange as Function,
            confirmLabel: props.confirmRnPickerLabel,
            onConfirm: props.onRnPickerConfirm,
            onDismiss: props.onRnPickerDismiss,
          })
          Keyboard.dismiss()
        },
        icon: props.icon || mdiUnfoldMoreHorizontal,
      })
    } else if (props.type === 'PARK') {
      Object.assign(props, {
        inputElement: renderPark(),
        onTouchPress: () => {
          if (!$.isFocusing && !$.isParkNameFocusing) {
            inputRef.current?.focus()
          }
        },
      })
    } else {
      Object.assign(props, {
        inputElement: (
          <RnTextInput
            ref={inputRef}
            {...omit(props, [
              'type',
              'label',
              'valueRender',
              'icon',
              'iconRender',
              'onValueChange',
              'onCreateBtnPress',
              'createBtnIcon',
              'onRemoveBtnPress',
              'removeBtnIcon',
              'disabled',
              'description',
              'nested',
              'boxed',
              'error',
            ])}
            onBlur={flow([
              () => $.set('isFocusing', false),
              props.onBlur || noop,
            ])}
            onChangeText={txt => props.onValueChange?.(txt)}
            onFocus={flow([
              () => $.set('isFocusing', true),
              props.onFocus || noop,
            ])}
            onSubmitEditing={flow([
              props.onCreateBtnPress || noop,
              props.onSubmitEditing || noop,
            ])}
            style={[
              css.Field_TextInput,
              tcss.TextInput,
              props.boxed && css.Field_TextInput__boxed,
              props.boxed &&
                !(props as TextInputProps).multiline &&
                boxedLine(),
              props.style,
            ]}
            value={props.value as string}
          />
        ),
        onTouchPress: () => inputRef.current?.focus(),
      })
    }
  }
  if (props.disabled) {
    props.inputElement = null
    props.onTouchPress = undefined
  }
  const Container = props.onTouchPress ? RnTouchableOpacity : View
  const label = (
    <View
      pointerEvents='none'
      style={[
        css.Field_Label,
        props.nested && css.Field_Label__nested,
        props.boxed && css.Field_Label__boxed,
      ]}
    >
      <RnText
        small
        style={[
          css.Field_LabelText,
          tcss.LabelText,
          props.boxed && css.Field_LabelText__boxed,
        ]}
      >
        {props.label}
      </RnText>
    </View>
  )

  return (
    <>
      <Container
        accessible={!props.inputElement}
        onPress={props.onTouchPress}
        style={[
          css.Field,
          tcss.Field,
          props.boxed && [css.Field__boxed, tcss.Boxed],
          props.boxed &&
            !props.error &&
            ($.isFocusing || $.isParkNameFocusing) &&
            tcss.BoxedFocus,
          props.boxed && !!props.error && tcss.BoxedBad,
          !props.boxed &&
            ($.isFocusing || $.isParkNameFocusing) &&
            css.Field__focusing,
          props.disabled && !props.boxed && css.Field__disabled,
          props.transparent && css.Field__transparent,
          props.nested && css.Field__nested,
          !!props.description && css.Field__noBorder,
        ]}
      >
        {/* Fix form auto fill style on web */}
        {!isWeb && label}
        {
          <View
            // new arch flattens this view when pointerEvents turns null, which re-parents the input and moves focus to the first field
            collapsable={false}
            pointerEvents={
              ($.isFocusing || $.isParkNameFocusing ? null : 'none') as any
            }
          >
            {props.inputElement || (
              <RnTextInput
                editable={!disablePark}
                disabled
                maxLength={props?.maxLength || 100000}
                placeholder={props.placeholder}
                placeholderTextColor='grey'
                secureTextEntry={!!(props.secureTextEntry && props.value)}
                style={[
                  css.Field_TextInput,
                  tcss.TextInput,
                  props.boxed && css.Field_TextInput__boxed,
                  props.boxed && boxedLine(),
                  props.disabled && css.Field_TextInput__disabled,
                  props.disabled && props.boxed && tcss.LockedText,
                  props.textInputStyle,
                ]}
                value={
                  props.valueRender?.(props.value) ||
                  props.value ||
                  (props.placeholder ? '' : '\u200a')
                }
              />
            )}
            {!$.isFocusing && disablePark && (
              <View style={StyleSheet.absoluteFill} />
            )}
          </View>
        }
        {/* Fix form auto fill style on web */}
        {isWeb && label}
        {props.iconRender?.(props.value) ||
          (props.icon && (
            <RnIcon
              path={props.icon}
              pointerEvents='none'
              style={[
                css.Field_Icon,
                props.disabled && css.Field_ControlDisabled,
              ]}
            />
          ))}
        {props.boxed && props.disabled && (
          <View pointerEvents='none' style={tcss.Lock}>
            <RnIcon path={mdiLock} size={18} color={tcss.Muted.color} />
          </View>
        )}
        {props.loading && (
          <View style={css.Loading}>
            <ActivityIndicator size='small' color='white' />
          </View>
        )}
      </Container>
      {!!props.description && (
        <RnText
          normal
          small
          style={[
            css.Field_Description,
            props.nested && css.Field_Description__nested,
            props.disabled && css.Field_Description__disabled,
          ]}
        >
          {props.description}
        </RnText>
      )}
      {props.error && props.boxed && (
        <View style={tcss.Err}>
          <RnIcon
            path={mdiAlert}
            size={14}
            color={tcss.ErrText.color}
            style={tcss.ErrIcon}
          />
          <RnText style={tcss.ErrText}>{props.error}</RnText>
        </View>
      )}
      {props.error && !props.boxed && (
        <RnTouchableOpacity
          onPress={() => inputRef.current?.focus()}
          style={css.Field_Error}
        >
          <View style={css.Field_ErrorInner}>
            <RnIcon
              color={v.colors.danger}
              path={mdiCardsDiamond}
              style={css.Field_ErrorIcon}
            />
            <RnText small style={css.Field_ErrorLabel}>
              {props.error}
            </RnText>
          </View>
        </RnTouchableOpacity>
      )}
    </>
  )
})
