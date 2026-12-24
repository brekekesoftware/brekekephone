import { observer } from 'mobx-react'
import { useEffect, useRef } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { VideoViewItem } from '#/components/VideoViewItem'
import type { Call } from '#/stores/Call'
import { checkMutedRemoteUser } from '#/utils/checkMutedRemoteUser'

type CallVideoCarouselProps = {
  call: Call
}

export const CallVideosCarousel = observer(
  ({
    call: {
      localStreamObject,
      videoStreamActive,
      updateVideoStreamActive,
      videoClientSessionTable,
      toggleSwitchCamera,
      isFrontCamera,
      remoteUserOptionsTable,
      mutedVideo,
      toggleVideo,
    },
  }: CallVideoCarouselProps) => {
    const refScroll = useRef<ScrollView>(null)

    useEffect(() => {
      if (
        (videoClientSessionTable.length && !videoStreamActive) ||
        !videoClientSessionTable.find(
          item => item.vId === videoStreamActive?.vId,
        )
      ) {
        updateVideoStreamActive(videoClientSessionTable[0])
      }
      if (!videoClientSessionTable.length) {
        updateVideoStreamActive(null)
      }
    }, [updateVideoStreamActive, videoClientSessionTable, videoStreamActive])

    return (
      !!localStreamObject && (
        <View style={styles.streams}>
          <View style={styles.own}>
            <VideoViewItem
              sourceObject={localStreamObject}
              view={{ width: 88, height: 120 }}
              showSwitchCamera
              onSwitchCamera={() => toggleSwitchCamera()}
              isFrontCamera={isFrontCamera}
              enabled={!mutedVideo}
              toggleVideo={toggleVideo}
            />
          </View>
          {videoClientSessionTable.length > 1 && (
            <ScrollView
              horizontal
              style={styles.scrollView}
              contentContainerStyle={styles.contentScrollView}
              showsHorizontalScrollIndicator={false}
              ref={refScroll}
              overScrollMode='never'
            >
              {videoClientSessionTable.map(item => (
                <VideoViewItem
                  sourceObject={item.remoteStreamObject}
                  active={item.vId === videoStreamActive?.vId}
                  key={item.vId}
                  view={{ width: 72, height: 72 }}
                  onSelect={() => updateVideoStreamActive(item)}
                  enabled={checkMutedRemoteUser(
                    remoteUserOptionsTable?.[item.user]?.muted,
                  )}
                />
              ))}
            </ScrollView>
          )}
        </View>
      )
    )
  },
)

// design call-more.html .vid: your picture top right in the video card,
// the other people as small tiles bottom left, above the name tag
const styles = StyleSheet.create({
  streams: {
    ...StyleSheet.absoluteFill,
    zIndex: 11,
    pointerEvents: 'box-none',
  },
  own: {
    position: 'absolute',
    top: 12,
    right: 12,
  },
  scrollView: {
    position: 'absolute',
    left: 0,
    // full width: the own picture and its buttons end above the tiles, and 112 cut the third one
    right: 0,
    bottom: 36,
  },
  contentScrollView: { gap: 8, paddingHorizontal: 12 },
})
