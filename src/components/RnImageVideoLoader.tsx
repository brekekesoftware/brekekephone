import FastImage from '@d11/react-native-fast-image'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useCallback, useMemo, useRef, useState } from 'react'
import type { ViewProps } from 'react-native'
import { Dimensions, Modal, StatusBar, StyleSheet, View } from 'react-native'
import ImageViewer from 'react-native-image-zoom-viewer-fixed'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { VideoRef } from 'react-native-video'
import Video from 'react-native-video'

import {
  mdiClose,
  mdiImageBrokenVariant,
  mdiPause,
  mdiPlay,
} from '#/assets/icons'
import { RnIcon } from '#/components/RnIcon'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ActivityIndicator } from '#/components/Spinner'
import type { ChatFile } from '#/stores/chatStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { formatDuration } from '#/utils/formatDuration'

// design .pic: a 10rem x 7.5rem tile with the big radius; loading = a dark veil with a
// spinner (and the percent while sending); a video = one round play button on both phones
const getCss = themed(t =>
  StyleSheet.create({
    Tile: {
      width: 160,
      height: 120,
      borderRadius: t.radiusLg,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    Fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    Veil: { backgroundColor: t.text, opacity: 0.45 },
    Pct: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    PctText: { color: t.bg, fontSize: 16, fontWeight: '700' },
    Play: {
      width: 48,
      height: 48,
      borderRadius: 24,
      paddingLeft: 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.bg,
    },
    // design .viewer: the photo or video on the dark text colour, one × at the top right
    Viewer: { flex: 1, backgroundColor: t.text },
    Close: {
      position: 'absolute',
      right: 8,
      zIndex: 10,
      elevation: 2,
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Video: {
      width: Dimensions.get('screen').width,
      flex: 1,
    },
    // design .vctl: pause, time, a bar to move in the video, length
    Ctl: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingTop: 16,
      paddingLeft: 8,
      paddingRight: 16,
    },
    CtlBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    CtlText: { color: t.bg, fontSize: 14 },
    Track: { flex: 1, height: 24, justifyContent: 'center' },
    TrackLine: {
      height: 6,
      borderRadius: 3,
      overflow: 'hidden',
      backgroundColor: t.lineStrong,
    },
    TrackFill: { height: 6, backgroundColor: t.bg },
  }),
)

const VideoFull: FC<{ uri: string }> = observer(({ uri }) => {
  const css = getCss()
  const insets = useSafeAreaInsets()
  const ref = useRef<VideoRef>(null)
  const [paused, setPaused] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [trackWidth, setTrackWidth] = useState(0)
  const seek = (x: number) => {
    if (trackWidth && length) {
      ref.current?.seek((x / trackWidth) * length)
    }
  }
  return (
    <>
      <Video
        ref={ref}
        source={{ uri }}
        paused={paused}
        resizeMode='contain'
        style={css.Video}
        onLoad={e => setLength(e.duration)}
        onProgress={e => setTime(e.currentTime)}
        onEnd={() => setPaused(true)}
      />
      <View style={[css.Ctl, { paddingBottom: insets.bottom + 16 }]}>
        <RnTouchableOpacity
          accessibilityLabel={paused ? intl`Play` : intl`Pause`}
          onPress={() => setPaused(!paused)}
          style={css.CtlBtn}
        >
          <RnIcon
            path={paused ? mdiPlay : mdiPause}
            color={ctx.theme.t.bg}
            size={28}
          />
        </RnTouchableOpacity>
        <RnText style={css.CtlText}>{formatDuration(time * 1000)}</RnText>
        <RnTouchableOpacity
          style={css.Track}
          onLayout={e => setTrackWidth(e.nativeEvent.layout.width)}
          onPress={e => seek(e.nativeEvent.locationX)}
        >
          <View style={css.TrackLine}>
            <View
              style={[
                css.TrackFill,
                { width: length ? `${(time / length) * 100}%` : 0 },
              ]}
            />
          </View>
        </RnTouchableOpacity>
        <RnText style={css.CtlText}>{formatDuration(length * 1000)}</RnText>
      </View>
    </>
  )
})

export const RnImageVideoLoader: FC<ViewProps & ChatFile> = observer(
  ({ url, state, fileType, save, incoming, transferPercent }) => {
    const css = getCss()
    const t = ctx.theme.t
    const insets = useSafeAreaInsets()
    const [visible, setIsVisible] = useState(false)

    const convertUri = useCallback((_?: string) => {
      if (!_) {
        return ''
      }
      if (_.startsWith('content://')) {
        return _
      }
      const nextUrl = _.startsWith('file://') ? _ : `file://${_}`
      return nextUrl
    }, [])

    const images = useMemo(
      () => (url ? [{ url: convertUri(url) }] : undefined),
      [url, convertUri],
    )
    const isLoading =
      (state !== 'success' && state !== 'failure' && state !== 'stopped') ||
      (save && save === 'started')
    const isLoadFailed =
      state === 'failure' || state === 'stopped' || (save && save === 'failure')
    const isLoadSuccess =
      state === 'success' && !!url && save && save === 'success'

    const onShowImage = useCallback(() => {
      if (images?.length) {
        setIsVisible(true)
      }
    }, [images])

    const onRequestClose = () => {
      setIsVisible(false)
    }
    return (
      <View style={css.Tile}>
        {fileType === 'image' && !!url && !isLoadFailed && (
          <RnTouchableOpacity
            disabled={!isLoadSuccess}
            onPress={onShowImage}
            style={css.Fill}
          >
            <FastImage
              source={{ uri: convertUri(url) }}
              style={css.Fill}
              resizeMode='cover'
            />
          </RnTouchableOpacity>
        )}
        {fileType !== 'image' && isLoadSuccess && (
          <>
            <Video
              source={{ uri: convertUri(url) }}
              resizeMode='cover'
              muted
              paused={true}
              style={css.Fill}
              preventsDisplaySleepDuringVideoPlayback={false}
            />
            <RnTouchableOpacity
              accessibilityLabel={intl`Play`}
              onPress={onShowImage}
              style={css.Play}
            >
              <RnIcon path={mdiPlay} color={t.text} size={24} />
            </RnTouchableOpacity>
          </>
        )}
        {isLoading && !isLoadFailed && (
          <>
            <View style={[css.Fill, css.Veil]} />
            <View style={css.Pct}>
              {/* board .pic .pct: the plain spinner, its quarter in the action colour */}
              <ActivityIndicator size='small' color={t.action} />
              {!incoming && !!transferPercent && (
                <RnText style={css.PctText}>{transferPercent}%</RnText>
              )}
            </View>
          </>
        )}
        {isLoadFailed && (
          <RnIcon path={mdiImageBrokenVariant} color={t.text3} size={32} />
        )}
        <Modal
          visible={visible}
          animationType='slide'
          onRequestClose={onRequestClose}
        >
          {/* board chat-viewer: white clock and battery over the dark viewer (iPhone drew them black) */}
          <StatusBar barStyle='light-content' />
          <View style={css.Viewer}>
            <RnTouchableOpacity
              accessibilityLabel={intl`Close`}
              style={[css.Close, { top: insets.top + 2 }]}
              onPress={onRequestClose}
            >
              <RnIcon path={mdiClose} color={t.bg} size={28} />
            </RnTouchableOpacity>
            {isLoadSuccess &&
              (fileType === 'image' ? (
                <ImageViewer
                  imageUrls={images}
                  backgroundColor={t.text}
                  renderIndicator={() => <View />}
                />
              ) : (
                <View style={[css.Viewer, { paddingTop: insets.top + 48 }]}>
                  <VideoFull uri={convertUri(url)} />
                </View>
              ))}
          </View>
        </Modal>
      </View>
    )
  },
)
