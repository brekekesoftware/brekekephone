import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { View } from 'react-native'
import { launchImageLibrary } from 'react-native-image-picker'
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera'

// A card photo from the phone's Photos (no permission: the system picker);
//   '' when the person cancels
export const pickCardPhoto = () =>
  new Promise<string>((resolve, reject) =>
    launchImageLibrary({ mediaType: 'photo', selectionLimit: 1 }, r =>
      r.errorMessage
        ? reject(new Error(r.errorMessage))
        : resolve(r.assets?.[0]?.uri || ''),
    ),
  )

// The live back camera for card scan; takePhoto gives a file:// path to the photo.
export type CardCameraRef = { takePhoto(): Promise<string> }
export const CardCamera = forwardRef<
  CardCameraRef,
  {
    style?: StyleProp<ViewStyle>
    onDenied?(): void
    // board ai-card-shot-failed: no back camera, the scan page says so
    onNoCamera?(no: boolean): void
  }
>((p, ref) => {
  const device = useCameraDevice('back')
  const { hasPermission, requestPermission } = useCameraPermission()
  const cam = useRef<Camera>(null)
  useEffect(() => {
    if (!hasPermission) {
      requestPermission().then(ok => !ok && p.onDenied?.())
    }
  }, [hasPermission, requestPermission])
  const { onNoCamera } = p
  useEffect(() => {
    onNoCamera?.(hasPermission && !device)
  }, [hasPermission, device, onNoCamera])
  useImperativeHandle(ref, () => ({
    takePhoto: async () => {
      const f = await cam.current?.takePhoto()
      // iOS gives a file:// URL already (seen on the iPhone: 'File does not exist')
      return !f
        ? ''
        : f.path.startsWith('file://')
          ? f.path
          : `file://${f.path}`
    },
  }))
  if (!device || !hasPermission) {
    return <View style={p.style} />
  }
  return (
    <Camera ref={cam} style={p.style} device={device} isActive photo={true} />
  )
})
