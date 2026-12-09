import { observer } from 'mobx-react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { v } from '#/components/variables'
import { ctx } from '#/stores/ctx'
import { RnLoading } from '#/stores/RnLoading'

const css = StyleSheet.create({
  RnLoadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: v.layerBg,
    alignItems: 'center',
    justifyContent: 'center',
    ...v.backdropZindex,
  },
})

export const RnLoadingOverlay = observer(() =>
  !RnLoading.count ||
  (ctx.mfa.accountId && ctx.mfa.isShowing(ctx.mfa.accountId)) ? null : (
    <View
      testID='loading-overlay'
      onResponderTerminationRequest={() => false}
      onStartShouldSetResponder={() => true}
      style={css.RnLoadingOverlay}
    >
      <ActivityIndicator size='large' color='white' />
    </View>
  ),
)
