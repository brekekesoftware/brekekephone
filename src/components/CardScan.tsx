import type { FC } from 'react'
import { useRef, useState } from 'react'
import { Modal, StatusBar, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { mdiImageMultiple, mdiLock } from '#/assets/icons'
import type { CardCameraRef } from '#/components/CardCamera'
import { CardCamera, pickCardPhoto } from '#/components/CardCamera'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isWeb } from '#/config'
import { intl } from '#/stores/intl'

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
  Side: { flex: 1 },
  Side__end: { alignItems: 'flex-end' },
  // Photos: a quiet round button on the right, like the iOS camera's photo well
  Pick: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginRight: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'hsla(0, 0%, 100%, 0.16)',
  },
  PickIcon: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 24,
    width: 24,
    height: 24,
  },
  Cancel: {
    paddingHorizontal: 16,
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
})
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
}> = p => {
  const cam = useRef<CardCameraRef>(null)
  const [busy, setBusy] = useState(false)
  const insets = useInsets()
  const shoot = async () => {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      const uri = await cam.current?.takePhoto()
      if (uri) {
        p.onPhoto(uri)
      }
    } catch (err) {
      console.log('card photo failed', err)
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
          <CardCamera ref={cam} style={StyleSheet.absoluteFill} />
          <RnText style={css.Hint}>{intl`Fit the card in the frame`}</RnText>
          <View style={css.Frame} pointerEvents='none'>
            {cornerLines(6).map((s, i) => (
              <View key={i} style={s} />
            ))}
          </View>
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
        <View style={css.Bar}>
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
                size={24}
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
