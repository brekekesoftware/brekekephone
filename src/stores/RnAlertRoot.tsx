import { flow } from 'lodash'
import { observer } from 'mobx-react'
import type { ReactElement } from 'react'
import { useEffect } from 'react'
import {
  Animated,
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'

import { mdiLayers } from '#/assets/icons'
import { BalancedText } from '#/components/BalancedText'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { useSheetBottom } from '#/components/RootView'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import type { ErrorRnAlert2, PromptRnAlert } from '#/stores/RnAlert'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import { useAnimationOnDidMount } from '#/utils/animation'
import { boxHeight, isLarge } from '#/utils/largeFont'

// design .sheet (base.css:190-196, like ai-model-sheet): a bottom card with the
//   title, the words in quiet grey, the main button full width and a text
//   button under it (was a centred white box with black and teal caps buttons)
const getCss = themed(t =>
  StyleSheet.create({
    // above the call page's own zIndex views: iOS flattens their parents, so they are siblings of this one
    Root: { justifyContent: 'flex-end', zIndex: 200 },
    Backdrop: { backgroundColor: t.bg },
    Sheet: {
      alignItems: 'center',
      // Android draws the title 1 pt lower in its line than the board
      paddingTop: Platform.OS === 'android' ? 23 : 24,
      paddingHorizontal: 16,
      paddingBottom: 40,
      borderTopLeftRadius: t.radiusLg,
      borderTopRightRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      shadowColor: 'black',
      shadowOpacity: 0.3,
      shadowRadius: 17.5,
      shadowOffset: { width: 0, height: 15 },
      elevation: 16,
    },
    // large font: the words scroll and the buttons stay on screen
    Sheet__large: { maxHeight: '92%' },
    Body: { alignSelf: 'stretch', flexGrow: 0, flexShrink: 1 },
    BodyContent: { alignItems: 'center' },
    // an error with no body: keep the 28 pt from the title to the button
    // queue chip: more sheets wait behind this one
    Queue: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'center',
      ...boxHeight(28, 2),
      paddingHorizontal: 12,
      borderRadius: 14,
      backgroundColor: t.surface,
      // design many.html popup-queue: a sheet span's 1rem + the 0.25rem gap
      marginBottom: 20,
    },
    // RnIcon is flex: 1 by default: that stretched the chip across the sheet (iPhone)
    QueueIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 14, marginRight: 6 },
    // design many.html popup-queue: `.sheet > span` gives the chip its 14 pt text and text-3
    QueueText: {
      color: t.text3,
      fontSize: 14,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
    },
    TitleOnlyGap: {
      height: 16,
    },
    Title: {
      marginTop: 8,
      color: t.text,
      fontSize: 20,
      // design .sheet > b: the page's line height, 1.4
      lineHeight: 28,
      fontWeight: '700',
      textAlign: 'center',
      // Android draws this line 1 pt lower in its box than the board and iOS
      ...Platform.select({ android: { position: 'relative', top: -1 } }),
    },
    Message: {
      alignSelf: 'stretch',
      marginTop: 4,
      // design .sheet > span: 1rem under it + the 0.25rem gap + the button's
      // 0.5rem = 28 pt to the button (on iPhone before: 20, account-remove)
      marginBottom: 16,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
    },
    // design app-error: 1rem + the 0.25rem gap - the detail's own 0.75rem = 8 pt to the small detail
    MessageOverDetail: {
      marginBottom: 8,
    },
    // design app-error: the detail is the last line, 28 pt over the button
    Detail: {
      alignSelf: 'stretch',
      marginBottom: 16,
      color: t.text3,
      fontSize: 12,
      lineHeight: 17,
      textAlign: 'center',
    },
    Primary: {
      alignSelf: 'stretch',
      ...boxHeight(48),
      marginTop: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    Danger: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    DangerText: { color: t.missed },
    Text: {
      alignSelf: 'stretch',
      ...boxHeight(48),
      // design .sheet > button: 0.5rem + the 0.25rem gap (before: 4)
      marginTop: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    TextText: { color: t.action, fontSize: 16, fontWeight: '600' },
  }),
)

// old callers pass caps words (CANCEL, DISCARD); the design writes buttons in
//   sentence case. OK and words with no Latin letters stay as they are.
const sentence = (w?: string | boolean) =>
  typeof w === 'string' &&
  w.length > 2 &&
  /[A-Z]/.test(w) &&
  w === w.toUpperCase()
    ? w.charAt(0) + w.slice(1).toLowerCase()
    : w

const RnAlertR = ({
  error,
  prompt,
  more = 0,
}: {
  more?: number
  error?: ErrorRnAlert2
  prompt?: PromptRnAlert
}) => {
  const css = getCss()
  const sheetBottom = useSheetBottom()
  // the sheet sits at the bottom: an open keyboard would cover half of it
  useEffect(() => {
    Keyboard.dismiss()
  }, [])
  const a = useAnimationOnDidMount({
    opacity: [0, 1],
    translateY: [Dimensions.get('screen').height, 0],
  })
  let props: {
    title: string
    message: string | ReactElement
    dismissText?: string | boolean
    confirmText?: string | boolean
    dismissOnBackdropPress?: boolean
    danger?: boolean
    onConfirm(): void
    onDismiss(): void
  }
  if (prompt) {
    const { message, onConfirm, onDismiss, title, greedy, ...rest } = prompt
    props = {
      title,
      message:
        typeof message !== 'string' ? (
          <View style={css.Message}>{message}</View>
        ) : greedy ? (
          <RnText style={css.Message}>{message}</RnText>
        ) : (
          <BalancedText
            body
            style={css.Message}
            lineHeight={css.Message.lineHeight}
          >
            {message}
          </BalancedText>
        ),
      dismissText: intl`CANCEL`,
      confirmText: intl`REMOVE`,
      onConfirm: flow(
        [RnAlert.dismiss, onConfirm as any].filter((f: Function) => f),
      ),
      onDismiss: flow(
        [RnAlert.dismiss, onDismiss as any].filter((f: Function) => f),
      ),
      ...rest,
    }
  } else if (error) {
    const { err, message, note, unexpectedErr, ...rest } = error
    const errMessage =
      unexpectedErr?.message || err?.message || (err ? `${err}` : '')
    // design app-error: the title says what failed (no bare 'Error'), then
    // an optional line on what it means, then the system's own words small
    const title = unexpectedErr
      ? intl`An unexpected error occurred`
      : message || intl`Error`
    props = {
      title,
      message: (
        <>
          {!!note && (
            <BalancedText
              body
              style={[css.Message, !!errMessage && css.MessageOverDetail]}
              lineHeight={css.Message.lineHeight}
            >
              {note}
            </BalancedText>
          )}
          {!!errMessage && <RnText style={css.Detail}>{errMessage}</RnText>}
          {!note && !errMessage && <View style={css.TitleOnlyGap} />}
        </>
      ),
      confirmText: 'OK',
      onConfirm: RnAlert.dismiss,
      onDismiss: RnAlert.dismiss,
      ...rest,
    }
  } else {
    return null
  }
  const title = !!props.title && (
    <BalancedText style={css.Title} lineHeight={css.Title.lineHeight}>
      {props.title}
    </BalancedText>
  )
  return (
    <View style={[StyleSheet.absoluteFill, css.Root]}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          css.Backdrop,
          // design dim: the page shows through at 35%
          { opacity: Animated.multiply(a.opacity, 0.65) },
        ]}
      >
        <RnTouchableOpacity
          disabled={props.dismissOnBackdropPress === false}
          onPress={props.onDismiss}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        style={[
          css.Sheet,
          isLarge() && css.Sheet__large,
          sheetBottom,
          { transform: [{ translateY: a.translateY }] },
        ]}
      >
        {more > 0 && (
          <View style={css.Queue} testID='alert-queue-chip'>
            <RnIcon
              path={mdiLayers}
              size={14}
              color={ctx.theme.t.text3}
              style={css.QueueIcon}
            />
            <RnText style={css.QueueText}>
              {intl`+${more} more after this`}
            </RnText>
          </View>
        )}
        {isLarge() ? (
          <ScrollView style={css.Body} contentContainerStyle={css.BodyContent}>
            {title}
            {props.message}
          </ScrollView>
        ) : (
          <>
            {title}
            {props.message}
          </>
        )}
        <RnTouchableOpacity
          onPress={props.onConfirm}
          style={[css.Primary, props.danger && css.Danger]}
        >
          <RnText style={[css.PrimaryText, props.danger && css.DangerText]}>
            {sentence(props.confirmText)}
          </RnText>
        </RnTouchableOpacity>
        {props.dismissText && (
          <RnTouchableOpacity onPress={props.onDismiss} style={css.Text}>
            <RnText style={css.TextText}>{sentence(props.dismissText)}</RnText>
          </RnTouchableOpacity>
        )}
      </Animated.View>
    </View>
  )
}

export const RnAlertRoot = observer(() => {
  const a0 = RnAlert.alerts.find(a => a)
  console.log(
    `RnAlert debug: root render count=${RnAlert.alertsCount} a0=${a0 ? ('prompt' in a0 ? 'prompt' : 'error') : 'none'}`,
  )
  if (!RnAlert.alertsCount || !a0) {
    return null
  }
  return <RnAlertR {...a0} more={RnAlert.alertsCount - 1} />
})
