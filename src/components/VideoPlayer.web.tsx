import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'

import { ActivityIndicator } from '#/components/Spinner'

const css = StyleSheet.create({
  loading: {
    flex: 1,
    width: '100%',
    height: '100%',
    padding: 50,
  },
})

export const VideoPlayer = observer(
  (p: { sourceObject: MediaStream; isShowLoading?: boolean }) =>
    p.sourceObject ? (
      <video
        ref={video => {
          if (video) {
            video.srcObject = p.sourceObject
          }
        }}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
        }}
        playsInline
        autoPlay
      />
    ) : p.isShowLoading ? (
      <ActivityIndicator style={css.loading} />
    ) : (
      <View style={css.loading} />
    ),
)
