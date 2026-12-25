import { observer } from 'mobx-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { mdiChevronRight } from '#/assets/icons'
import { presenceDotColor } from '#/components/ContactUserItem'
import { Navigation } from '#/components/HeaderNavigation'
import {
  RnIcon,
  RnText,
  RnTextInput,
  RnTouchableOpacity,
} from '#/components/Rn'
import { ToastItem } from '#/components/ToastRoot'
import { isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { boxHeight, isLarge, isStacked } from '#/utils/largeFont'
import { shownStatus } from '#/utils/myStatusShown'

export const myStatusHeight = 60

const getCss = themed(t =>
  StyleSheet.create({
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      // sits in the page top under the tabs (design .top .setrow): fixed 12 + 48
      ...boxHeight(myStatusHeight - 12),
      marginHorizontal: 16,
      marginTop: 12,
      paddingLeft: 12,
      paddingRight: 10,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    // large font: the status goes under 'My status', the chevron stays at the end
    RowStack: { flex: 1, alignItems: 'flex-start' },
    RowLine: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
    RowLabel: {
      flex: isStacked() ? 0 : 1,
      color: t.text,
      fontSize: 16,
      fontWeight: '500',
    },
    RowValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    RowValueText: {
      color: t.text2,
      fontSize: 14,
      ...(isAndroid ? { top: -1 } : null),
    },
    Dot: { width: 8, height: 8, borderRadius: 4 },
    DotRing: { borderWidth: 1.5, borderColor: t.text3 },
    // RnIcon is flex: 1 by default and would take half the row
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    Backdrop: { flex: 1, backgroundColor: t.bg, opacity: 0.65 },
    // the sheet rides up with the keyboard, so the note field stays in sight (A12: it hid behind it)
    Lift: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    // large font: the sheet ends under the status bar; 'Done' stays and the rest
    // scrolls
    LiftTall: { justifyContent: 'flex-end' },
    SheetTall: { flexShrink: 1 },
    Body: { flexGrow: 0 },
    BodyContent: { gap: 4 },
    Sheet: {
      gap: 4,
      paddingTop: 24,
      paddingHorizontal: 16,
      // A68: the board's 40 holds its 24 home bar; Android's nav bar is that bar
      paddingBottom: isAndroid ? 16 : 40,
      borderTopLeftRadius: t.radiusLg,
      borderTopRightRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      shadowColor: 'black',
      shadowOpacity: 0.3,
      shadowRadius: 35,
      shadowOffset: { width: 0, height: 15 },
      elevation: 16,
    },
    // design contacts-status-typing: the keyboard covers the home bar, so 1rem
    // under the help line is enough (40 left a gap over the keyboard)
    SheetTyping: { paddingBottom: 16 },
    Grab: {
      alignSelf: 'center',
      width: 36,
      height: 5,
      borderRadius: 3,
      marginTop: -12,
      marginBottom: 8,
      backgroundColor: t.lineStrong,
    },
    Head: { flexDirection: 'row', alignItems: 'center' },
    // large font: the title keeps its width, Done goes under it when both do
    // not fit in one row
    Head__large: { flexWrap: 'wrap', columnGap: 8 },
    // flex 0: the Title's flex: 1 would make its basis 0 and never let it wrap
    Title__large: { flex: 0, flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
    Done__large: { marginLeft: 'auto' },
    Title: { flex: 1, color: t.text, fontSize: 20, fontWeight: '700' },
    Done: {
      paddingVertical: 8,
      paddingLeft: 8,
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
    },
    Seg: { marginTop: 12, marginHorizontal: -16 },
    Field: {
      // fixed: Android's own line of the design font made a minHeight field 62
      ...boxHeight(48, 8),
      marginTop: 12,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
      color: t.text,
      fontSize: 16,
      ...({ outlineWidth: 0 } as object),
    },
    // design .lift .field.active: the page colour with an action ring while typing
    FieldIn: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderWidth: 1,
      borderColor: t.action,
      backgroundColor: t.bg,
    },
    Help: { marginTop: 8, color: t.text3, fontSize: 12, lineHeight: 18 },
    // design settings-status-error: the toast sits at the top, the sheet covers the bottom
    ToastTop: { position: 'absolute', left: 16, right: 16 },
  }),
)

const statusKeys = ['online', 'busy', 'offline']

// the UC client says status 0 (Invisible) once it is disconnected, so offline the
// sheet showed 'Invisible' as picked (board settings-status-error keeps the user's pick):
// keep the last status read while UC was connected, for the same account
type Me = ReturnType<typeof ctx.uc.me>
let lastMe: { id: string; me: Me } | undefined
const readMe = (): Me => {
  const me = ctx.uc.me()
  const ok = ctx.auth.ucState === 'success'
  if (ok) {
    lastMe = { id: ctx.auth.signedInId, me }
  }
  const last =
    !lastMe || lastMe.id !== ctx.auth.signedInId
      ? undefined
      : { status: lastMe.me.status, statusText: lastMe.me.statusText || '' }
  return shownStatus(me, ok, last, ctx.auth.getCurrentAccount()?.ucLastStatus)
}
// keep the status with the account, so an app restart does not show 'Invisible'
// while UC signs in (iPhone)
const saveMe = (me: Me) => {
  const ca = ctx.auth.getCurrentAccount()
  if (
    !ca ||
    ctx.auth.ucState !== 'success' ||
    (ca.ucLastStatus?.status === me.status &&
      ca.ucLastStatus?.statusText === (me.statusText || ''))
  ) {
    return
  }
  ctx.account.upsertAccount({
    id: ca.id,
    ucLastStatus: { status: me.status, statusText: me.statusText || '' },
  })
}

export const MyStatus = observer(() => {
  const css = getCss()
  const t = ctx.theme.t
  const [me, setMe] = useState(readMe)
  // the page can open before UC is signed in: read the status again once it is
  // (it showed 'Invisible' while the user was Online, until the row was tapped)
  const ucState = ctx.auth.ucState
  useEffect(() => {
    setMe(readMe())
  }, [ucState])
  useEffect(() => {
    saveMe(me)
  }, [me])
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [typing, setTyping] = useState(false)
  // a failed save while the sheet is open: its own toast (iOS draws the Modal over ToastRoot)
  const [failed, setFailed] = useState(0)
  const openRef = useRef(false)
  openRef.current = open
  const insetTop = useSafeAreaInsets().top
  const large = isLarge()
  const Body = large ? ScrollView : Fragment
  const labels: { [k: string]: string } = {
    online: intl`Online`,
    busy: intl`Busy`,
    offline: intl`Invisible`,
    idle: intl`Away`,
  }
  const save = (status: string, statusText: string) =>
    ctx.uc
      .setStatus(status, statusText)
      .then(() => setMe(readMe()))
      .catch((err: Error) => {
        console.error('MyStatus setStatus failed', err)
        const msg = intl`Status not changed. Check the connection and try again.`
        if (openRef.current) {
          setFailed(Date.now())
        } else {
          ctx.toast.warning(msg, 5000)
        }
      })
  const close = () => {
    setOpen(false)
    if (note !== (me.statusText || '')) {
      save(me.status, note)
    }
  }
  return (
    <>
      <RnTouchableOpacity
        style={css.Row}
        onPress={() => {
          const m = readMe()
          setMe(m)
          setNote(m.statusText || '')
          setOpen(true)
        }}
      >
        <View style={isStacked() ? css.RowStack : css.RowLine}>
          <RnText style={css.RowLabel}>{intl`My status`}</RnText>
          <View style={css.RowValue}>
            <View
              style={[
                css.Dot,
                { backgroundColor: presenceDotColor(me.status) },
                me.status === 'offline' && css.DotRing,
              ]}
            />
            <RnText style={css.RowValueText}>{labels[me.status]}</RnText>
          </View>
        </View>
        <RnIcon
          path={mdiChevronRight}
          color={t.text3}
          size={24}
          style={css.Chevron}
        />
      </RnTouchableOpacity>
      <Modal transparent visible={open} onRequestClose={close}>
        <Pressable style={css.Backdrop} onPress={close} />
        <KeyboardAvoidingView
          style={[css.Lift, large && [css.LiftTall, { top: insetTop + 8 }]]}
          pointerEvents='box-none'
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              css.Sheet,
              typing && css.SheetTyping,
              large && css.SheetTall,
            ]}
          >
            <View style={css.Grab} />
            <View style={[css.Head, large && css.Head__large]}>
              <RnText style={[css.Title, large && css.Title__large]}>
                {intl`My status`}
              </RnText>
              <RnTouchableOpacity
                onPress={close}
                style={large && css.Done__large}
              >
                <RnText style={css.Done}>{intl`Done`}</RnText>
              </RnTouchableOpacity>
            </View>
            <Body
              {...(large && {
                style: css.Body,
                contentContainerStyle: css.BodyContent,
                keyboardShouldPersistTaps: 'handled' as const,
              })}
            >
              <View style={css.Seg}>
                <Navigation
                  menu=''
                  subMenu=''
                  items={statusKeys.map(k => ({
                    key: k,
                    label: labels[k],
                    active: me.status === k,
                    onPress: () => save(k, note),
                  }))}
                />
              </View>
              <RnTextInput
                style={[css.Field, typing && css.FieldIn]}
                value={note}
                onFocus={() => setTyping(true)}
                onBlur={() => setTyping(false)}
                onChangeText={setNote}
                onSubmitEditing={close}
                placeholder={intl`Note, e.g. Out until 15:00`}
                placeholderTextColor={t.text3}
              />
              <RnText style={css.Help}>
                {intl`Colleagues see this next to your name.`}
              </RnText>
            </Body>
          </View>
        </KeyboardAvoidingView>
        {!!failed && (
          <View style={[css.ToastTop, { top: insetTop }]}>
            <ToastItem
              key={failed}
              data={{
                id: String(failed),
                msg: intl`Status not changed. Check the connection and try again.`,
                type: 'warning',
              }}
              onEnd={() => setFailed(0)}
            />
          </View>
        )}
      </Modal>
    </>
  )
})
