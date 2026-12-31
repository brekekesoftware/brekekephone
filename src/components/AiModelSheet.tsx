import { observer } from 'mobx-react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'

import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { boxHeight } from '#/utils/largeFont'

// design ai-model-sheet: a feature needs the model and it is not on this phone yet.
//   The download waits for the call to end and for Wi-Fi (aiStore pauses it in a call).
const getCss = themed(t =>
  StyleSheet.create({
    Backdrop: { flex: 1, backgroundColor: t.bg, opacity: 0.65 },
    Sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      paddingTop: 24,
      paddingHorizontal: 16,
      // A68: the board's 40 holds its 24 home bar; Android's nav bar is that bar
      paddingBottom: isAndroid ? 16 : 40,
      borderTopLeftRadius: t.radiusLg,
      borderTopRightRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      shadowColor: 'black',
      shadowOpacity: 0.3,
      shadowRadius: 17.5,
      shadowOffset: { width: 0, height: 15 },
      elevation: 16,
    },
    Title: {
      marginTop: 8,
      color: t.text,
      fontSize: 20,
      lineHeight: 29,
      fontWeight: '700',
      textAlign: 'center',
    },
    Size: {
      marginTop: 4,
      marginBottom: 16,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
    },
    Help: {
      alignSelf: 'stretch',
      marginTop: 4,
      marginBottom: 8,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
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
    Text: {
      alignSelf: 'stretch',
      ...boxHeight(48),
      marginTop: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    TextText: { color: t.action, fontSize: 16, fontWeight: '600' },
  }),
)

export const AiModelSheet = observer(() => {
  if (!ctx.ai.sheet) {
    return null
  }
  const css = getCss()
  return (
    <Modal transparent animationType='fade' onRequestClose={ctx.ai.closeSheet}>
      <Pressable style={css.Backdrop} onPress={ctx.ai.closeSheet} />
      <View style={css.Sheet}>
        <RnText style={css.Title}>{intl`Captions need the AI model`}</RnText>
        <RnText style={css.Size}>{intl`One download, 1.4 GB`}</RnText>
        <RnText style={css.Help}>
          {intl`What you say and show is never sent out. The model is loaded only while you use it, so the app stays light and calls still come in.`}
        </RnText>
        <RnTouchableOpacity
          onPress={ctx.ai.downloadAfterCall}
          style={css.Primary}
        >
          <RnText style={css.PrimaryText}>
            {intl`Download on Wi-Fi after this call`}
          </RnText>
        </RnTouchableOpacity>
        <RnTouchableOpacity onPress={ctx.ai.closeSheet} style={css.Text}>
          <RnText style={css.TextText}>{intl`Not now`}</RnText>
        </RnTouchableOpacity>
      </View>
    </Modal>
  )
})
