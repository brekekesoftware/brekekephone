import { observer } from 'mobx-react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { RnText } from '#/components/Rn'
import { v } from '#/components/variables'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnLoading } from '#/stores/RnLoading'
import { themed } from '#/stores/themeStore'

const getCss = themed(t =>
  StyleSheet.create({
    RnLoadingOverlay: {
      ...StyleSheet.absoluteFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Busy: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 12,
      paddingHorizontal: 20,
      borderRadius: t.radius,
      backgroundColor: t.surface,
      ...v.boxShadow,
    },
    BusyText: { color: t.text2, fontSize: 14 },
    Spin: { color: t.action },
  }),
)

export const RnLoadingOverlay = observer(() => {
  const css = getCss()
  return !RnLoading.count ||
    (ctx.mfa.accountId && ctx.mfa.isShowing(ctx.mfa.accountId)) ? null : (
    <View
      testID='loading-overlay'
      onResponderTerminationRequest={() => false}
      onStartShouldSetResponder={() => true}
      style={css.RnLoadingOverlay}
    >
      <View style={css.Busy}>
        <ActivityIndicator size='small' color={css.Spin.color} />
        <RnText style={css.BusyText}>{intl`Saving…`}</RnText>
      </View>
    </View>
  )
})
