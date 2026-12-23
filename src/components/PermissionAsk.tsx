import { action, observable } from 'mobx'
import { observer } from 'mobx-react'
import type { ReactNode } from 'react'
import { useContext, useEffect, useState } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { ScrollView, StyleSheet, View } from 'react-native'
import { openSettings } from 'react-native-permissions'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'

import {
  mdiCamera,
  mdiCellphone,
  mdiCheck,
  mdiMicrophone,
  mdiPhone,
} from '#/assets/icons'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { SettingsRow } from '#/components/SettingsRow'
import { isAndroid, isIos } from '#/config'
import { intl } from '#/stores/intl'
import { closeLanExplain, lanExplain } from '#/stores/lanExplainStore'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import { addBackCloser } from '#/utils/backCloser'
import { BrekekeUtils } from '#/utils/BrekekeUtils'

const mdiBell =
  'M21,19V20H3V19L5,17V11C5,7.9 7.03,5.17 10,4.29C10,4.19 10,4.1 10,4A2,2 0 0,1 12,2A2,2 0 0,1 14,4C14,4.1 14,4.19 14,4.29C16.97,5.17 19,7.9 19,11V17L21,19M14,21A2,2 0 0,1 12,23A2,2 0 0,1 10,21'
const mdiBattery =
  'M16.67,4H15V2H9V4H7.33A1.33,1.33 0 0,0 6,5.33V20.67C6,21.4 6.6,22 7.33,22H16.67A1.33,1.33 0 0,0 18,20.67V5.33C18,4.6 17.4,4 16.67,4Z'
const mdiLayers =
  'M12,16L19.36,10.27L21,9L12,2L3,9L4.63,10.27M12,18.54L4.62,12.81L3,14.07L12,21.07L21,14.07L19.37,12.8L12,18.54Z'
const mdiBluetooth =
  'M14.88,16.29L13,18.17V14.41M13,5.83L14.88,7.71L13,9.58M17.71,7.71L12,2H11V9.58L6.41,5L5,6.41L10.59,12L5,17.58L6.41,19L11,14.41V22H12L17.71,16.29L13.41,12L17.71,7.71Z'

// design app.html .perm page and v219.html lanAsk: a full page (.done.ask head,
// .opts rows, .acts.col: help, 20 below it the button, 40 to the bottom)
const getCss = themed(t =>
  StyleSheet.create({
    Screen: { ...StyleSheet.absoluteFill, backgroundColor: t.bg },
    // large font setting: the page scrolls instead of cutting
    Content: { flexGrow: 1, paddingHorizontal: 16 },
    // .perm adds its own 16 to the .acts 16
    PermActs: { paddingHorizontal: 16 },
    Primary: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    Text: {
      minHeight: 48,
      marginTop: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Spacer: { flex: 1 },
    // design .perm .opts .setrow > svg
    RowIcon: { color: t.action },
    Head: { alignItems: 'center', paddingHorizontal: 8, paddingBottom: 8 },
    // RnIcon's box is flex: 1: in this column it got 0 height and the bell covered the title
    //   (Samsung); flexGrow 0 makes RnIcon use flexBasis = size
    HeadIcon: { flexGrow: 0 },
    Title: {
      marginTop: 16,
      color: t.text,
      fontSize: 24,
      lineHeight: 33.6,
      fontWeight: '700',
      textAlign: 'center',
    },
    Why: {
      marginTop: 8,
      color: t.text2,
      fontSize: 16,
      lineHeight: 22.4,
      textAlign: 'center',
    },
    SheetWhy: {
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
    },
    Rows: { marginHorizontal: -16 },
    Help: {
      marginBottom: 20,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
    },
    Off: { marginLeft: 8, color: t.text3, fontSize: 14 },
    Go: { paddingVertical: 8, paddingLeft: 8 },
    // Android draws the word at a row's right 1.3 pt low against the title (A68)
    GoText: {
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
      ...(isAndroid ? { top: -1.7 } : null),
    },
    Tag: {
      flexDirection: 'row',
      alignItems: 'center',
      marginRight: 4,
      paddingHorizontal: 6,
      borderRadius: 4,
      backgroundColor: 'hsla(145, 60%, 40%, 0.14)',
      ...(isAndroid ? { top: -0.7 } : null),
    },
    // design .setrow span beats .tag: 14 on a 1.5 line, 6 after the check
    TagText: {
      marginLeft: 6,
      color: 'hsl(145, 60%, 28%)',
      fontSize: 14,
      lineHeight: 21,
      fontWeight: '600',
      ...(isAndroid ? { top: -1.3 } : null),
    },
    TagIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 12 },
    Action: { color: t.action },
  }),
)

type Row = [string, string, string]
const micRow = (): Row => [
  mdiMicrophone,
  intl`Microphone`,
  intl`To talk on calls`,
]
const notifyRow = (): Row => [
  mdiBell,
  intl`Notifications`,
  intl`To ring while the app is closed`,
]
const phoneRow = (): Row => [
  mdiPhone,
  intl`Phone calls`,
  intl`To show calls like phone calls (Android)`,
]
const camRow = (): Row => [mdiCamera, intl`Camera`, intl`For video calls`]
const nearbyRow = (): Row => [
  mdiBluetooth,
  intl`Nearby devices`,
  intl`For Bluetooth headsets`,
]
const batteryRow = (): Row => [
  mdiBattery,
  intl`No battery limit`,
  intl`Disable battery optimization`,
]
const lockRow = (): Row => [
  mdiCellphone,
  intl`Show on lock screen`,
  intl`And pop-up windows in the background`,
]
const overlayRow = (): Row => [
  mdiLayers,
  intl`Display over other apps`,
  intl`Overlay permission`,
]

const Head = ({
  icon,
  title,
  why,
}: {
  icon: string
  title: string
  why: string
}) => {
  const css = getCss()
  return (
    <View style={css.Head}>
      <RnIcon
        color={css.Action.color}
        path={icon}
        size={64}
        style={css.HeadIcon}
      />
      <RnText title style={css.Title}>
        {title}
      </RnText>
      <RnText style={css.Why}>{why}</RnText>
    </View>
  )
}

// the board's 40 under the button holds the phone's home bar: take the iPhone's own off it;
// Android's navigation bar is outside the board, 16 above it is what the board leaves
const Acts = ({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) => {
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0
  const paddingBottom = isIos ? Math.max(0, 40 - bottom) : 16
  return <View style={[{ paddingBottom }, style]}>{children}</View>
}

const Page = ({ children }: { children: ReactNode }) => {
  const css = getCss()
  return (
    <ScrollView style={css.Screen} contentContainerStyle={css.Content}>
      {children}
    </ScrollView>
  )
}

const explain = observable.box<((ok: boolean) => void) | null>(null, {
  deep: false,
})
const closeExplain = action((ok: boolean) => {
  const resolve = explain.get()
  explain.set(null)
  resolve?.(ok)
})

export const PermExplainRoot = observer(() => {
  const css = getCss()
  if (!explain.get()) {
    return null
  }
  const rows = isIos
    ? [micRow(), notifyRow(), camRow()]
    : [micRow(), notifyRow(), phoneRow(), camRow(), nearbyRow()]
  return (
    <Page>
      <View style={css.Spacer} />
      <Head
        icon={mdiMicrophone}
        title={intl`Let calls reach you`}
        why={intl`Brekeke Phone needs these to ring and to talk.`}
      />
      <View style={css.Rows}>
        {rows.map(([icon, label, sub]) => (
          <SettingsRow
            key={label}
            icon={icon}
            iconColor={css.RowIcon.color}
            label={label}
            sub={sub}
          />
        ))}
      </View>
      <View style={css.Spacer} />
      <Acts style={css.PermActs}>
        <RnText
          style={css.Help}
        >{intl`Next, your phone asks for each one.`}</RnText>
        <RnTouchableOpacity
          onPress={() => closeExplain(true)}
          style={css.Primary}
        >
          <RnText style={css.PrimaryText}>{intl`Continue`}</RnText>
        </RnTouchableOpacity>
        <RnTouchableOpacity
          onPress={() => closeExplain(false)}
          style={css.Text}
        >
          <RnText style={css.GoText}>{intl`Not now`}</RnText>
        </RnTouchableOpacity>
      </Acts>
    </Page>
  )
})

export const showPermExplain = () =>
  new Promise<boolean>(
    action(resolve => {
      explain.set(resolve)
    }),
  )

// mdi lan (brekeke-proposals design-boards screens/v219.html icon lan)
export const mdiLan =
  'M10,2C8.89,2 8,2.89 8,4V7C8,8.11 8.89,9 10,9H11V11H2V13H6V15H5C3.89,15 3,15.89 3,17V20C3,21.11 3.89,22 5,22H9C10.11,22 11,21.11 11,20V17C11,15.89 10.11,15 9,15H8V13H16V15H15C13.89,15 13,15.89 13,17V20C13,21.11 13.89,22 15,22H19C20.11,22 21,21.11 21,20V17C21,15.89 20.11,15 19,15H18V13H22V11H13V9H14C15.11,9 16,8.11 16,7V4C16,2.89 15.11,2 14,2H10M10,4H14V7H10V4M5,17H9V20H5V17M15,17H19V20H15V17Z'

// board v04-ask (proposal v2.19 04): Android 17, a PBX on the local network, before Android asks
export const LanExplainRoot = observer(() => {
  const css = getCss()
  if (!lanExplain.get()) {
    return null
  }
  return (
    <Page>
      <View style={css.Spacer} />
      <Head
        icon={mdiLan}
        title={intl`Find your PBX on this network`}
        why={intl`Your PBX is on the office network. Android asks you to allow Brekeke Phone to reach it.`}
      />
      <View style={css.Spacer} />
      <Acts>
        <RnText
          style={css.Help}
        >{intl`Next, Android shows its own question.`}</RnText>
        <RnTouchableOpacity
          onPress={() => closeLanExplain(true)}
          style={css.Primary}
        >
          <RnText style={css.PrimaryText}>{intl`Continue`}</RnText>
        </RnTouchableOpacity>
        <RnTouchableOpacity
          onPress={() => closeLanExplain(false)}
          style={css.Text}
        >
          <RnText style={css.GoText}>{intl`Not now`}</RnText>
        </RnTouchableOpacity>
      </Acts>
    </Page>
  )
})

export const checkAndroidScreenOff = async () => ({
  battery: await BrekekeUtils.permCheckIgnoringBatteryOptimizations(),
  lock: await BrekekeUtils.permCheckAndroidLpc(),
  overlay: await BrekekeUtils.permCheckOverlay(),
})
type ScreenOff = Awaited<ReturnType<typeof checkAndroidScreenOff>>

const PermAndroid = (p: { initial: ScreenOff; close: () => void }) => {
  const css = getCss()
  const [on, setOn] = useState(p.initial)
  const allow = async (request: () => Promise<boolean>) => {
    await request()
    setOn(await checkAndroidScreenOff())
  }
  // Android Back closes the page and goes on, like Continue
  const { close } = p
  useEffect(() => addBackCloser(close), [close])
  const rows: [Row, boolean, () => Promise<boolean>][] = [
    [
      batteryRow(),
      on.battery,
      BrekekeUtils.permRequestIgnoringBatteryOptimizations,
    ],
    [lockRow(), on.lock, BrekekeUtils.permRequestAndroidLpc],
    [overlayRow(), on.overlay, BrekekeUtils.permRequestOverlay],
  ]
  return (
    <Page>
      <View style={css.Spacer} />
      <Head
        icon={mdiBell}
        title={intl`Ring when the screen is off`}
        why={intl`Android can stop the app to save power. Allow these three.`}
      />
      <View style={css.Rows}>
        {rows.map(([[icon, label, sub], allowed, request]) => (
          <SettingsRow
            key={label}
            icon={icon}
            iconColor={css.RowIcon.color}
            label={label}
            sub={sub}
            right={
              allowed ? (
                <View style={css.Tag}>
                  <RnIcon
                    color={css.TagText.color}
                    path={mdiCheck}
                    size={12}
                    style={css.TagIcon}
                  />
                  <RnText style={css.TagText}>{intl`Allowed`}</RnText>
                </View>
              ) : (
                <RnTouchableOpacity
                  onPress={() => allow(request)}
                  style={css.Go}
                >
                  <RnText style={css.GoText}>{intl`Allow`}</RnText>
                </RnTouchableOpacity>
              )
            }
          />
        ))}
      </View>
      <View style={css.Spacer} />
      <Acts style={css.PermActs}>
        <RnText
          style={css.Help}
        >{intl`Allow opens the Android setting.`}</RnText>
        <RnTouchableOpacity onPress={close} style={css.Primary}>
          <RnText style={css.PrimaryText}>{intl`Continue`}</RnText>
        </RnTouchableOpacity>
      </Acts>
    </Page>
  )
}

type AndroidAsk = { initial: ScreenOff; resolve: () => void }
const androidAsk = observable.box<AndroidAsk | null>(null, { deep: false })
const closeAndroidAsk = action(() => {
  const ask = androidAsk.get()
  androidAsk.set(null)
  ask?.resolve()
})

export const PermAndroidRoot = observer(() => {
  const ask = androidAsk.get()
  return ask ? (
    <PermAndroid initial={ask.initial} close={closeAndroidAsk} />
  ) : null
})

export const showPermAndroid = (initial: ScreenOff) =>
  new Promise<void>(
    action(resolve => {
      // asked again while open: the older caller goes on
      androidAsk.get()?.resolve()
      androidAsk.set({ initial, resolve })
    }),
  )

export type PermOff = {
  micro?: boolean
  notify?: boolean
  phone?: boolean
  cam?: boolean
  nearby?: boolean
  battery?: boolean
  lock?: boolean
  overlay?: boolean
}

const PermOffRows = ({ off }: { off: PermOff }) => {
  const css = getCss()
  const rows: [boolean | undefined, Row][] = [
    [off.battery, batteryRow()],
    [off.lock, lockRow()],
    [off.overlay, overlayRow()],
    [off.micro, micRow()],
    [off.notify, notifyRow()],
    [off.phone, phoneRow()],
    [off.cam, camRow()],
    [off.nearby, nearbyRow()],
  ]
  return (
    <>
      <RnText style={css.SheetWhy}>
        {intl`You said no before, so only the phone’s Settings can turn them on.`}
      </RnText>
      <View style={css.Rows}>
        {rows
          .filter(([isOff]) => isOff)
          .map(([, [icon, label, sub]]) => (
            <SettingsRow
              key={label}
              icon={icon}
              iconColor={css.RowIcon.color}
              label={label}
              sub={sub}
              right={<RnText style={css.Off}>{intl`Off`}</RnText>}
            />
          ))}
      </View>
    </>
  )
}

export const showPermOff = (off: PermOff) =>
  RnAlert.prompt({
    title: intl`Turn these on in Settings`,
    message: <PermOffRows off={off} />,
    onConfirm: openSettings,
    confirmText: intl`Open Settings`,
    dismissText: intl`Cancel`,
  })
