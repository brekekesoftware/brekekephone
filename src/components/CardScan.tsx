import type { FC } from 'react'
import { useRef, useState } from 'react'
import { Linking, Modal, StatusBar, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  mdiAlertCircle,
  mdiCamera,
  mdiImage,
  mdiImageMultiple,
  mdiLock,
} from '#/assets/icons'
import type { CardCameraRef } from '#/components/CardCamera'
import { CardCamera, pickCardPhoto } from '#/components/CardCamera'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isAndroid, isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'

// design ai-card-scan: the back camera over the whole screen, a card frame,
//   Cancel at the bottom left and one round shutter
const dark = 'hsl(210, 10%, 12%)'
const corner = { position: 'absolute', borderColor: '#fff' } as const
const css = StyleSheet.create({
  Root: { flex: 1, backgroundColor: dark },
  View: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'hsl(30, 8%, 24%)',
    overflow: 'hidden',
  },
  Hint: {
    position: 'absolute',
    top: 20,
    left: 0,
    right: 0,
    textAlign: 'center',
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  Frame: { width: 312, height: 192 },
  TL: { ...corner, top: -2, left: -2, width: 56, height: 48 },
  TR: { ...corner, top: -2, right: -2, width: 56, height: 48 },
  BL: { ...corner, bottom: -2, left: -2, width: 56, height: 48 },
  BR: { ...corner, bottom: -2, right: -2, width: 56, height: 48 },
  Priv: {
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // a number basis: RnIcon's flex: 1 with basis 'auto' is a 0 px box on iOS
  PrivIcon: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 14,
    width: 14,
    height: 14,
    marginRight: 4,
  },
  PrivText: { color: 'hsla(0, 0%, 100%, 0.75)', fontSize: 12 },
  Bar: {
    height: 144,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  // board .bar: its lower 24 is the home bar's room; Android's nav bar stands there instead
  Bar__overNav: { height: 120, paddingBottom: 0 },
  Side: { flex: 1 },
  Side__end: { alignItems: 'flex-end' },
  // Photos: a plain white icon in a 44 px tap box at the right edge (board ai-card-scan .lib)
  Pick: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  PickIcon: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 28,
    width: 28,
    height: 28,
  },
  Cancel: {
    // board .cam .bar: the word starts at the bar's 24; the tap box grows the other ways
    paddingVertical: 12,
    paddingRight: 16,
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  Ring: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 3,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  Shutter: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#fff' },
  Shutter__busy: { opacity: 0.5 },
  Denied: { alignItems: 'center', paddingHorizontal: 32, gap: 8 },
  DeniedTitle: { color: '#fff', fontSize: 17, fontWeight: '600' },
  DeniedHelp: {
    color: 'hsla(0, 0%, 100%, 0.75)',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  DeniedBtn: { padding: 8, color: '#fff', fontSize: 16, fontWeight: '600' },
  // fixed size as PrivIcon: flex: 1 of RnIcon pushed the words down, under the
  // privacy line
  BlankIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 32, height: 32 },
  // board ai-card-shot-failed: the viewfinder goes blank, the words in its middle
  Blank: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 8,
    backgroundColor: 'hsl(210, 10%, 8%)',
  },
})

// design ai-card-denied: on New entry, a banner with Settings in place of
//   Scan, and Choose from Photos under it
const getFormCss = themed(t =>
  StyleSheet.create({
    Banner: {
      // the page drops its 8 gap for it (PagePhonebookCreate): 12 under the title
      marginTop: 0,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      padding: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 20, width: 20, height: 20 },
    IconColor: { color: t.warn },
    Text: { flex: 1, minWidth: 0 },
    Title: { color: t.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    Sub: { color: t.text3, fontSize: 14, lineHeight: 20 },
    Link: { padding: 8, color: t.action, fontSize: 14, fontWeight: '600' },
    Pick: {
      height: 48,
      marginTop: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    PickText: { color: t.action, fontSize: 16, fontWeight: '600' },
  }),
)
export const CardDenied: FC<{ onPhoto(uri: string): void }> = p => {
  const fcss = getFormCss()
  const pick = () =>
    pickCardPhoto()
      .then(uri => uri && p.onPhoto(uri))
      .catch(err => {
        console.log('card pick failed', err)
        // board ai-card-denied-pick-failed: say it and the two ways on; the form stays
        ctx.toast.warning(
          intl`Couldn’t open the photo. Choose another photo, or turn on the camera in Settings.`,
          4000,
        )
      })
  return (
    <>
      <View style={fcss.Banner}>
        <RnIcon
          path={mdiCamera}
          size={20}
          color={fcss.IconColor.color}
          style={fcss.Icon}
        />
        <View style={fcss.Text}>
          <RnText style={fcss.Title}>{intl`Camera access is off`}</RnText>
          <RnText style={fcss.Sub}>
            {/* the board breaks before 'a card'; the Japanese words have no such pair */}
            {intl`Turn it on in Settings to scan a card, or choose a photo of the card.`.replace(
              'a card',
              'a\u00a0card',
            )}
          </RnText>
        </View>
        <RnTouchableOpacity onPress={() => Linking.openSettings()}>
          <RnText style={fcss.Link}>{intl`Settings`}</RnText>
        </RnTouchableOpacity>
      </View>
      <RnTouchableOpacity onPress={pick} style={fcss.Pick}>
        <RnIcon
          path={mdiImage}
          size={20}
          color={fcss.PickText.color}
          style={fcss.Icon}
        />
        <RnText style={fcss.PickText}>{intl`Choose from Photos`}</RnText>
      </RnTouchableOpacity>
    </>
  )
}
// design ai-card-failed: the same banner, alert icon, Try again opens the camera
export const CardFailed: FC<{ onRetry(): void }> = p => {
  const fcss = getFormCss()
  return (
    <View style={fcss.Banner}>
      <RnIcon
        path={mdiAlertCircle}
        size={20}
        color={fcss.IconColor.color}
        style={fcss.Icon}
      />
      <View style={fcss.Text}>
        <RnText style={fcss.Title}>{intl`Could not read the card`}</RnText>
        <RnText style={fcss.Sub}>
          {intl`Take the photo again in good light, or type the details.`}
        </RnText>
      </View>
      <RnTouchableOpacity onPress={p.onRetry}>
        <RnText style={fcss.Link}>{intl`Try again`}</RnText>
      </RnTouchableOpacity>
    </View>
  )
}
const cornerLines = (r: number) => [
  [css.TL, { borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: r }],
  [css.TR, { borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: r }],
  [
    css.BL,
    { borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: r },
  ],
  [
    css.BR,
    { borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: r },
  ],
]

const zero = { top: 0, bottom: 0 }
const useInsets = isWeb ? () => zero : useSafeAreaInsets

export const CardScan: FC<{
  onPhoto(uri: string): void
  onCancel(): void
  onDenied?(): void
}> = p => {
  const cam = useRef<CardCameraRef>(null)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  const [noCam, setNoCam] = useState(false)
  const [failed, setFailed] = useState<'shot' | 'pick'>()
  const shown = denied ? undefined : noCam ? 'nocam' : failed
  const insets = useInsets()
  const shoot = async () => {
    if (busy) {
      return
    }
    setFailed(undefined)
    setBusy(true)
    try {
      const uri = await cam.current?.takePhoto()
      if (uri) {
        p.onPhoto(uri)
      }
    } catch (err) {
      console.log('card photo failed', err)
      setFailed('shot')
    } finally {
      setBusy(false)
    }
  }
  const pick = async () => {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      const uri = await pickCardPhoto()
      if (uri) {
        p.onPhoto(uri)
      }
    } catch (err) {
      console.log('card pick failed', err)
      setFailed('pick')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal animationType='slide' onRequestClose={p.onCancel} visible>
      <StatusBar barStyle='light-content' />
      <View
        style={[
          css.Root,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <View style={css.View}>
          <CardCamera
            ref={cam}
            style={StyleSheet.absoluteFill}
            onDenied={p.onDenied || (() => setDenied(true))}
            onNoCamera={setNoCam}
          />
          {denied ? (
            <View style={css.Denied}>
              <RnIcon path={mdiCamera} size={32} color='#fff' />
              <RnText
                style={css.DeniedTitle}
              >{intl`Camera access is off`}</RnText>
              <RnText style={css.DeniedHelp}>
                {intl`Turn it on in Settings to scan a card, or choose a photo of the card.`}
              </RnText>
              <RnTouchableOpacity onPress={() => Linking.openSettings()}>
                <RnText style={css.DeniedBtn}>{intl`Settings`}</RnText>
              </RnTouchableOpacity>
            </View>
          ) : (
            <RnText style={css.Hint}>{intl`Fit the card in the frame`}</RnText>
          )}
          {shown && (
            <View style={css.Blank}>
              <RnIcon
                path={mdiCamera}
                size={32}
                color='#fff'
                style={css.BlankIcon}
              />
              <RnText style={css.DeniedTitle}>
                {shown === 'nocam'
                  ? intl`No camera to scan with`
                  : shown === 'pick'
                    ? intl`Couldn’t open the photo`
                    : intl`Couldn’t take the photo`}
              </RnText>
              <RnText style={css.DeniedHelp}>
                {shown === 'nocam'
                  ? intl`Choose a photo of the card.`
                  : shown === 'pick'
                    ? intl`Choose another photo, or take one.`
                    : intl`Tap the shutter to try again, or choose a photo of the card.`}
              </RnText>
            </View>
          )}
          {!denied && !shown && (
            <View style={css.Frame} pointerEvents='none'>
              {cornerLines(6).map((s, i) => (
                <View key={i} style={s} />
              ))}
            </View>
          )}
          <View style={css.Priv}>
            <RnIcon
              path={mdiLock}
              size={14}
              color={css.PrivText.color}
              style={css.PrivIcon}
            />
            <RnText style={css.PrivText}>
              {intl`Read on this phone · photo not kept`}
            </RnText>
          </View>
        </View>
        <View
          style={[css.Bar, isAndroid && insets.bottom > 0 && css.Bar__overNav]}
        >
          <View style={css.Side}>
            <RnTouchableOpacity onPress={p.onCancel}>
              <RnText style={css.Cancel}>{intl`Cancel`}</RnText>
            </RnTouchableOpacity>
          </View>
          <RnTouchableOpacity
            accessibilityLabel={intl`Take photo`}
            onPress={shoot}
            style={css.Ring}
          >
            <View style={[css.Shutter, busy && css.Shutter__busy]} />
          </RnTouchableOpacity>
          <View style={[css.Side, css.Side__end]}>
            <RnTouchableOpacity
              accessibilityLabel={intl`Choose from Photos`}
              onPress={pick}
              style={css.Pick}
            >
              <RnIcon
                path={mdiImageMultiple}
                size={28}
                color='#fff'
                style={css.PickIcon}
              />
            </RnTouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  )
}
