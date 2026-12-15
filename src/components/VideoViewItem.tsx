import { observer } from 'mobx-react'
import { StyleSheet, TouchableOpacity, View } from 'react-native'

import { mdiCameraRotate, mdiVideo, mdiVideoOff } from '#/assets/icons'
import { RnIcon } from '#/components/RnIcon'
import { VideoPlayer } from '#/components/VideoPlayer'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'

type VideoViewItemProps = {
  sourceObject: MediaStream | null
  active?: boolean
  showSwitchCamera?: boolean
  onSwitchCamera?(): void
  onSelect?(item: MediaStream | null): void
  view: { width: number; height: number }
  enabled?: boolean
  isFrontCamera?: boolean
  toggleVideo?(): void
}

// design call-more.html .vid .own / .tile / .ownbtns: a picture with a 2 px page-colour
// ring; camera off = a dark tile with the camera-off icon; your own picture has
// camera on/off and switch camera as round page-colour buttons under it
const getCss = themed(t =>
  StyleSheet.create({
    Box: {
      borderRadius: t.radius,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: t.bg,
    },
    Active: {
      borderColor: t.accent,
    },
    Off: {
      backgroundColor: t.text,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Btns: {
      marginTop: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    Btn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: t.bg,
      justifyContent: 'center',
      alignItems: 'center',
    },
    BtnOn: {
      backgroundColor: t.accent,
    },
  }),
)

export const VideoViewItem = observer((props: VideoViewItemProps) => {
  const {
    sourceObject,
    active = false,
    onSwitchCamera,
    toggleVideo,
    showSwitchCamera = false,
    view,
    onSelect,
    enabled = true,
  } = props
  const c = ctx.call.getOngoingCall()
  const css = getCss()
  const t = ctx.theme.t
  const camOff = !!c && !(c.localVideoEnabled && !c.mutedVideo)
  return (
    <View style={{ width: view.width }}>
      <TouchableOpacity
        style={[
          css.Box,
          active && css.Active,
          !enabled && css.Off,
          { width: view.width, height: view.height },
        ]}
        disabled={!onSelect}
        onPress={() => onSelect?.(sourceObject)}
      >
        {enabled ? (
          <VideoPlayer sourceObject={sourceObject} zOrder={1} />
        ) : (
          <RnIcon path={mdiVideoOff} color={t.bg} size={28} />
        )}
      </TouchableOpacity>
      {showSwitchCamera && c && (
        <View style={css.Btns}>
          <TouchableOpacity
            accessibilityLabel={
              camOff ? intl`Turn camera on` : intl`Turn camera off`
            }
            onPress={toggleVideo}
            style={[css.Btn, camOff && css.BtnOn]}
          >
            <RnIcon
              path={camOff ? mdiVideoOff : mdiVideo}
              color={camOff ? t.onAccent : t.text}
            />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityLabel={intl`Switch camera`}
            onPress={onSwitchCamera}
            style={css.Btn}
          >
            <RnIcon path={mdiCameraRotate} color={t.text} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  )
})
