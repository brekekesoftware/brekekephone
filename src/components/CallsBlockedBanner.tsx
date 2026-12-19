import { observer } from 'mobx-react'
import type { FC } from 'react'
import type { LayoutChangeEvent } from 'react-native'
import { View } from 'react-native'
import { openSettings } from 'react-native-permissions'

import { mdiPhone } from '#/assets/icons'
import { bannerCss, getBannerThemeCss } from '#/components/ConnectionBanner'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { intl } from '#/stores/intl'

// board incoming-blocked (call-more.html inBlocked): Android, Phone access off = call pushes are dropped
export const CallsBlockedBanner: FC<{
  onLayout(e: LayoutChangeEvent): void
}> = observer(({ onLayout }) => {
  const tcss = getBannerThemeCss()
  return (
    <View style={bannerCss.Outer} onLayout={onLayout}>
      <View style={tcss.Banner}>
        <RnIcon
          path={mdiPhone}
          size={20}
          color={tcss.Icon.color}
          style={bannerCss.Icon}
        />
        <View style={bannerCss.Text}>
          <RnText style={tcss.Title}>{intl`Calls are blocked`}</RnText>
          <RnText style={tcss.Sub}>
            {intl`Allow Phone in Settings to receive calls.`}
          </RnText>
        </View>
        <RnTouchableOpacity
          onPress={() => void openSettings()}
          style={bannerCss.Retry}
        >
          <RnText style={tcss.Retry}>{intl`Settings`}</RnText>
        </RnTouchableOpacity>
      </View>
    </View>
  )
})
