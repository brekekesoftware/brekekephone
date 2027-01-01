import { observer } from 'mobx-react'
import { useEffect, useRef } from 'react'
import { Animated, Platform, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { mdiAlertCircleOutline, mdiCheck } from '#/assets/icons'
import { composeSize } from '#/components/FooterChatInput'
import { useTabBarBottom } from '#/components/FooterNavigation'
import { RnIcon, RnText } from '#/components/Rn'
import { isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { RnAlert } from '#/stores/RnAlert'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { RnPicker } from '#/stores/RnPicker'
import type { ToastType } from '#/stores/toastStore'

// design has one toast (.toast: background var(--text), words var(--bg));
//   an error or warning adds the warn icon like the design's .banner
const getBg = (_type: ToastType) => ctx.theme.t.text
const getFg = (_type: ToastType) => ctx.theme.t.bg

const s = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 72,
    zIndex: 1000,
    // the box must not take taps: on web 'bottom: undefined' keeps the 72 above, so
    //   with an alert open it covered the screen and the alert's buttons
    pointerEvents: 'box-none',
  },
  // design .toast: 0.75rem 1rem padding, 0.5rem between icon and words, theme radius
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 8,
    // design: 0 6px 16px 20% black
    shadowColor: 'black',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  icon: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 20,
  },
  // the message and its detail start at the same x (the message had an 8 px
  //   left margin for an icon that only success toasts have)
  body: { flex: 1, minWidth: 0 },
  text: {
    color: 'white',
    fontSize: 14,
    // board .toast: 14 x 1.4; without it the default line made the box 49 high on Android, not 44
    lineHeight: 20,
    fontWeight: '600',
  },
  errorDetail: {
    fontSize: 12,
    fontWeight: '400',
    opacity: 0.7,
    color: 'white',
    // board .toast: the detail's line starts 19 under the title's on Android (2 more put the box 62 high, not 60)
    marginTop: Platform.OS === 'android' ? 0 : 2,
  },
})

const TOAST_DISPLAY_DURATION = 2700

// also used on its own inside a Modal (iOS draws a Modal over ToastRoot): MyStatus
export const ToastItem = observer(
  ({
    data,
    onEnd,
  }: {
    data: {
      id: string
      msg: string | undefined
      type: ToastType
      err?: Error
    }
    onEnd: () => void
  }) => {
    const fade = useRef(new Animated.Value(0)).current
    const y = useRef(new Animated.Value(0)).current

    useEffect(() => {
      Animated.timing(fade, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }).start()

      const timer = setTimeout(
        () => {
          Animated.timing(fade, {
            toValue: 0,
            duration: 500,
            useNativeDriver: true,
          }).start(onEnd)
        },
        TOAST_DISPLAY_DURATION + (data.type === 'error' ? 2000 : 0),
      )

      return () => clearTimeout(timer)
    }, [fade, onEnd, data.type])

    const errorDetail = data.err?.message

    return (
      <Animated.View
        style={[
          s.item,
          {
            borderRadius: ctx.theme.t.radius,
            backgroundColor: getBg(data.type),
            opacity: fade,
            transform: [{ translateY: y }],
          },
        ]}
      >
        {data.type === 'success' && (
          <RnIcon
            path={mdiCheck}
            color={getFg(data.type)}
            size={20}
            style={s.icon}
          />
        )}
        {(data.type === 'error' || data.type === 'warning') && (
          <RnIcon
            path={mdiAlertCircleOutline}
            color={ctx.theme.t.warn}
            size={20}
            style={s.icon}
          />
        )}
        <View style={s.body}>
          {!!data?.msg && (
            // board .toast has no line limit; 3 lines keeps a 'Couldn’t send <file>. Check
            // the connection, then choose the file again.' whole (iPhone)
            <RnText
              numberOfLines={3}
              ellipsizeMode='tail'
              style={[s.text, { color: getFg(data.type) }]}
            >
              {data.msg}
            </RnText>
          )}
          {!!errorDetail && (
            <RnText
              numberOfLines={2}
              ellipsizeMode='tail'
              style={[s.errorDetail, { color: getFg(data.type) }]}
            >
              {errorDetail}
            </RnText>
          )}
        </View>
      </Animated.View>
    )
  },
)

// absolute children skip the root's safe-area padding: add the bottom inset, or on the
//   iPhone the toast sits on the tab bar
const useInsets = isWeb
  ? () => ({ top: 0, bottom: 0 })
  : () => useSafeAreaInsets()
// design .toast.top on the call page: 3.25rem from the top (call-more.html:11);
//   the root top, the item adds its 8 pt marginTop
export const callPageToastTop = (insetTop: number) => Math.max(44, insetTop - 6)
export const ToastRoot = observer(() => {
  const { top: insetTop, bottom } = useInsets()
  const tabBar = useTabBarBottom()
  // design settings-ringtone-call / settings-status-error: while a sheet is open the
  //   toast sits at the top, the sheet covers the bottom (alert sheets too: the toast
  //   sat over their buttons)
  //   boards call-failed / transfer-failed: on the call page the toast sits at the
  //   top, away from the End call button
  const place =
    RnPicker.currentRnPicker || RnAlert.alertsCount > 0
      ? { top: insetTop, bottom: undefined }
      : ctx.call.inPageCallManage
        ? { top: callPageToastTop(insetTop), bottom: undefined }
        : // board chat-send-failed: with the keyboard open the toast sits over the
          //   text box, not under the keyboard (iPhone: no toast seen while typing)
          RnKeyboard.isKeyboardShowing && RnKeyboard.keyboardHeight > 0
          ? { bottom: RnKeyboard.keyboardHeight + composeSize.height + 4 }
          : // design .toast bottom 5.75rem: 16 pt over the tab bar (base.css:202).
            //   On a chat it stays over the text box, which a long message makes
            //   taller, also with the keyboard closed
            {
              bottom: Math.max(
                tabBar.height - tabBar.reach + bottom + 16,
                composeSize.shown ? bottom + composeSize.height + 4 : 0,
              ),
            }
  return (
    <View style={[s.root, place]}>
      {ctx.toast.items.map(t => (
        <ToastItem key={t.id} data={t} onEnd={() => ctx.toast.hide(t.id)} />
      ))}
    </View>
  )
})
