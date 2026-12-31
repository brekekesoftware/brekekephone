import { useEffect, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'

import { PeerAvatar } from '#/components/PeerAvatar'
import { ActivityIndicator } from '#/components/Spinner'
import { ctx } from '#/stores/ctx'
import { checkImageUrl } from '#/utils/checkImageUrl'

const css = StyleSheet.create({
  image: {
    overflow: 'hidden',
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageError: {
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 100,
  },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#00000030',
    overflow: 'hidden',
    zIndex: 100,
  },
  full: {
    width: '100%',
    height: '100%',
  },
})

export const SmartImage = (p: {
  uri: string
  style: object
  incoming: boolean
  urlInfo?: string
  onTitle?: (title: string) => void
  pageCard?: boolean
  // the caller: a photo that did not load shows their initials (board call-photo-failed)
  name?: string
}) => {
  const [statusImageLoading, setStatusImageLoading] = useState(0)
  const [size, setSize] = useState(0)
  useEffect(() => {
    setStatusImageLoading(0)
  }, [p.uri])

  const onLoaded = () => {
    setStatusImageLoading(1)
  }
  const onImageLoadError = () => {
    setStatusImageLoading(2)
  }
  const onImageLoad = () => {
    setStatusImageLoading(1)
  }

  const isImageUrl =
    (ctx.auth.phoneappliEnabled() && !p.incoming) || checkImageUrl(p.uri)

  return (
    <View
      style={[css.image, p.style]}
      onLayout={event => {
        const { height } = event.nativeEvent.layout
        setSize(height)
      }}
    >
      {!statusImageLoading && (
        <ActivityIndicator
          size='small'
          color='white'
          style={[css.loading, css.full]}
        />
      )}
      {!isImageUrl ? (
        <div>
          <iframe
            title='Load Image'
            src={p.uri}
            height={size}
            width={size}
            onLoad={onLoaded}
            frameBorder='0'
          />
        </div>
      ) : (
        <Image
          source={{
            uri: p.uri,
          }}
          style={[css.image, { width: size, height: size }]}
          onError={onImageLoadError}
          onLoad={onImageLoad}
          resizeMode='cover'
        />
      )}
      {/* board call-photo-failed: the initials, like a person with no photo */}
      {statusImageLoading === 2 && isImageUrl && (
        <View style={[css.imageError, { width: size, height: size }]}>
          {!!p.name && !!size && (
            <PeerAvatar name={p.name} size={size} style={{ marginRight: 0 }} />
          )}
        </View>
      )}
    </View>
  )
}
