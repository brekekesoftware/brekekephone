import { forwardRef, useImperativeHandle } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { View } from 'react-native'

export const pickCardPhoto = async () => ''

// Web has no on-device model, so card scan never opens there: an empty viewfinder.
export type CardCameraRef = { takePhoto(): Promise<string> }
export const CardCamera = forwardRef<
  CardCameraRef,
  { style?: StyleProp<ViewStyle> }
>((p, ref) => {
  useImperativeHandle(ref, () => ({
    takePhoto: async () => 'about:blank',
  }))
  return <View style={p.style} />
})
