import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'

import {
  mdiMicrophoneOff,
  mdiPause,
  mdiPhoneHangup,
  mdiPlay,
} from '#/assets/icons'
import { ButtonIcon } from '#/components/ButtonIcon'
import { PeerAvatar } from '#/components/PeerAvatar'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnStacker } from '#/stores/RnStacker'
import { themed } from '#/stores/themeStore'
import { Duration } from '#/stores/timerStore'
import { callPhoto } from '#/utils/callPhoto'
import { toggleHoldWithToast } from '#/utils/holdToast'
import { isStacked } from '#/utils/largeFont'

// design call-more.html .cbar: a rounded accent-weak card under the status bar,
// face, name over the time, then Mute (or Resume) and End as 44 px round buttons
const getCss = themed(t =>
  StyleSheet.create({
    CallBar: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 8,
      marginBottom: 4,
      paddingVertical: 8,
      paddingLeft: 12,
      paddingRight: 8,
      borderRadius: t.radiusLg,
      backgroundColor: t.accentWeak,
    },
    Info: {
      flex: 1,
      minWidth: 0,
    },
    // large font: the buttons go on their own line under the name
    Stacked: { flexWrap: 'wrap', justifyContent: 'flex-end' },
    // the buttons stay together: they wrap as one
    Btns: { flexDirection: 'row', alignItems: 'center' },
    Stacked_Info: { minWidth: '75%' },
    Name: {
      fontSize: 16,
      lineHeight: 21,
      fontWeight: '600',
      color: t.text,
    },
    Time: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
      color: t.action,
      fontVariant: ['tabular-nums'],
    },
    Sub: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
      color: t.text2,
    },
    HeldRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    // RnIcon's box has flex: 1: in this row it took half the bar on the iPhone
    HeldIcon: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 16,
      width: 16,
      height: 16,
    },
    Btn: {
      padding: 12,
    },
    BtnBox: {
      marginHorizontal: 0,
      marginLeft: 12,
    },
    End: {
      padding: 10,
    },
  }),
)

export const CallBar = observer(() => {
  const oc = ctx.call.getOngoingCall()
  const top = RnStacker.stacks[RnStacker.stacks.length - 1]
  if (
    ctx.call.inPageCallManage ||
    !oc ||
    (oc.incoming && !oc.answered) ||
    top?.name === 'PageCallDtmfKeypad' ||
    top?.name === 'PageCallParksOngoing' ||
    // board call-bg: the Background calls page lists every call itself
    top?.name === 'PageCallBackgrounds' ||
    top?.name === 'PageCallTransferChooseUser' ||
    // board transfer-dial: the number page has no call bar either
    top?.name === 'PageCallTransferDial'
  ) {
    return null
  }
  const css = getCss()
  const t = ctx.theme.t
  const name = trimDisplayName(oc.getDisplayName())
  const photo = callPhoto(oc)
  // board call-bar-busy: Resume tapped, the PBX has not answered yet (Call.toggleHold sets
  // holding = false at once): 'Resuming…' and the spinner in the Resume button, not the time
  const resuming = oc.answered && !oc.holding && !!oc.rqLoadings['hold']
  return (
    <RnTouchableOpacity
      onPress={() => ctx.nav.goToPageCallManage({ isFromCallBar: true })}
      style={[css.CallBar, isStacked() && css.Stacked]}
    >
      {/* board call-bar: the photo or no face; a PBX picture that is a web page
          (the page card) drew an empty circle here, so it falls back to the UC photo */}
      {!!photo && <PeerAvatar name={name} avatar={photo} size={40} />}
      <View style={[css.Info, isStacked() && css.Stacked_Info]}>
        <RnText style={css.Name} numberOfLines={1}>
          {name}
        </RnText>
        {!oc.answered ? (
          <RnText style={css.Sub}>{intl`Calling…`}</RnText>
        ) : oc.holding ? (
          <View style={css.HeldRow}>
            <RnIcon
              path={mdiPause}
              color={t.warn}
              size={16}
              style={css.HeldIcon}
            />
            <RnText style={css.Sub}>
              {intl`On hold`}{' '}
              {/* RnText sets its own weight: give the time the Sub style so
                  'On hold 0:42' is one semibold line (board call-bar-held) */}
              <Duration style={[css.Sub, { fontVariant: ['tabular-nums'] }]}>
                {oc.heldAt || oc.answeredAt}
              </Duration>
            </RnText>
          </View>
        ) : resuming ? (
          <RnText style={css.Sub}>{intl`Resuming…`}</RnText>
        ) : (
          <Duration style={css.Time}>{oc.answeredAt}</Duration>
        )}
      </View>
      <View style={css.Btns}>
        {oc.answered && (oc.holding || resuming) ? (
          // own keys: the Resume spinner must not stay on in the Mute slot
          <ButtonIcon
            key='resume'
            bgcolor={resuming ? t.bg : t.accent}
            color={t.onAccent}
            noborder
            label={resuming ? intl`Resuming…` : intl`Resume`}
            onPress={() => toggleHoldWithToast(oc)}
            path={mdiPlay}
            size={20}
            style={css.Btn}
            styleContainer={css.BtnBox}
            loading={resuming || oc.rqLoadings['hold']}
          />
        ) : (
          oc.answered && (
            <ButtonIcon
              key='mute'
              bgcolor={oc.muted ? t.accent : t.bg}
              color={oc.muted ? t.onAccent : t.text}
              noborder
              label={intl`Mute`}
              onPress={() => oc.toggleMuted()}
              path={mdiMicrophoneOff}
              size={20}
              style={css.Btn}
              styleContainer={css.BtnBox}
            />
          )
        )}
        <ButtonIcon
          bgcolor={t.missed}
          color='white'
          noborder
          label={intl`End call`}
          onPress={oc.hangupWithUnhold}
          path={mdiPhoneHangup}
          size={24}
          style={css.End}
          styleContainer={css.BtnBox}
        />
      </View>
    </RnTouchableOpacity>
  )
})

// one line of spaces; a long name ends with … where it runs out of room (numberOfLines),
// not after 25 characters (board app-long-title)
export const trimDisplayName = (n?: string) =>
  (n || '').replace(/\s+/g, ' ').trim()
