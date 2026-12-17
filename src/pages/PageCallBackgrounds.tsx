import { observer } from 'mobx-react'
import { StyleSheet, View } from 'react-native'

import {
  mdiPause,
  mdiPhone,
  mdiPhoneForward,
  mdiPhoneHangup,
} from '#/assets/icons'
import { ButtonIcon } from '#/components/ButtonIcon'
import { Layout } from '#/components/Layout'
import { PeerAvatar } from '#/components/PeerAvatar'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { SettingsSection } from '#/components/SettingsRow'
import type { Call } from '#/stores/Call'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { Duration } from '#/stores/timerStore'
import { callPhoto } from '#/utils/callPhoto'

const answerGreen = 'hsl(145, 60%, 38%)'
const getCss = themed(t =>
  StyleSheet.create({
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingVertical: 8,
      paddingHorizontal: 16,
    },
    Info: { flex: 1, minWidth: 0 },
    Name: {
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
    },
    Num: { color: t.text3, fontSize: 14, lineHeight: 20 },
    Status: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginLeft: 12,
    },
    // RnIcon has flex: 1; a fixed size keeps it 16 px beside the words
    StatusIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 16, width: 16 },
    StatusText: {
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
      fontVariant: ['tabular-nums'],
    },
    Btn: { padding: 10 },
    BtnBox: { marginHorizontal: 0, marginLeft: 12 },
  }),
)

export const PageCallBackgrounds = observer(() => {
  const bg = ctx.call.calls.filter(c => c.id !== ctx.call.ongoingCallId)
  const oc = ctx.call.getOngoingCall()
  const css = getCss()
  const t = ctx.theme.t
  const renderItemCall = (c: Immutable<Call>, onPress?: () => void) => {
    const ringing = !c.answered && c.incoming
    const name = c.getDisplayName()
    const status = !c.answered ? (
      <RnText style={css.StatusText}>
        {c.incoming ? intl`Incoming call` : intl`Calling…`}
      </RnText>
    ) : c.transferring ? (
      <>
        <RnIcon
          path={mdiPhoneForward}
          color={t.action}
          size={16}
          style={css.StatusIcon}
        />
        <RnText style={css.StatusText}>{intl`Transferring`}</RnText>
      </>
    ) : c.holding ? (
      <>
        <RnIcon
          path={mdiPause}
          color={t.warn}
          size={16}
          style={css.StatusIcon}
        />
        <RnText style={css.StatusText}>{intl`On hold`}</RnText>
      </>
    ) : (
      <Duration style={css.StatusText}>{c.answeredAt}</Duration>
    )
    return (
      <RnTouchableOpacity
        key={c.id}
        disabled={!onPress}
        onPress={onPress}
        style={css.Row}
      >
        <PeerAvatar name={name} avatar={callPhoto(c)} size={40} />
        <View style={css.Info}>
          <RnText style={css.Name} numberOfLines={1}>
            {name}
          </RnText>
          {!!c.partyNumber && (
            <RnText style={css.Num} numberOfLines={1}>
              {c.partyNumber}
            </RnText>
          )}
        </View>
        <View style={css.Status}>{status}</View>
        <ButtonIcon
          bgcolor={t.missed}
          color='white'
          noborder
          label={ringing ? intl`Decline` : intl`End call`}
          onPress={c.hangupWithUnhold}
          path={mdiPhoneHangup}
          size={24}
          style={css.Btn}
          styleContainer={css.BtnBox}
        />
        {ringing && (
          <ButtonIcon
            bgcolor={answerGreen}
            color='white'
            noborder
            label={intl`Answer`}
            onPress={() => {
              c.answer()
              ctx.call.onSelectBackgroundCall(c)
            }}
            path={mdiPhone}
            size={24}
            style={css.Btn}
            styleContainer={css.BtnBox}
          />
        )}
      </RnTouchableOpacity>
    )
  }
  return (
    <Layout
      onBack={ctx.nav.backToPageCallManage}
      backLabel={oc?.getDisplayName()}
      title={intl`Background calls`}
    >
      <SettingsSection title={intl`Current call`} />
      {(oc ? [oc] : []).map(c =>
        renderItemCall(c, () => ctx.nav.backToPageCallManage()),
      )}
      {!!bg.length && <SettingsSection title={intl`Other calls`} />}
      {bg.map(c =>
        renderItemCall(
          c,
          !c.answered && c.incoming
            ? undefined
            : () => ctx.call.onSelectBackgroundCall(c),
        ),
      )}
    </Layout>
  )
})
