import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  mdiChevronRight,
  mdiClockOutline,
  mdiClose,
  mdiWeb,
} from '#/assets/icons'
import type { Conference } from '#/brekekejs'
import { Constants } from '#/brekekejs/ucclient'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { Duration } from '#/stores/timerStore'

// design chat-webchat (.prow.crow): globe face, who and one line of the last message,
// then only the action that fits: Answer (with the wait time), Join, › to open, × to remove
const getCss = themed(t =>
  StyleSheet.create({
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
      paddingHorizontal: 16,
    },
    Off: { opacity: 0.5 },
    Av: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    Txt: { flex: 1, minWidth: 0 },
    Name: {
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
    },
    Sub: { color: t.text3, fontSize: 14, lineHeight: 20 },
    Tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 6,
      borderRadius: 4,
      backgroundColor: 'hsla(36, 92%, 46%, 0.16)',
    },
    TagText: {
      color: 'hsl(30, 80%, 30%)',
      fontSize: 12,
      lineHeight: 18,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
    },
    Btn: {
      height: 36,
      // with the 1 px border: 14, as the board
      paddingHorizontal: 13,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    // design .primary has no border
    Btn__primary: {
      backgroundColor: t.accent,
      borderWidth: 0,
      paddingHorizontal: 14,
    },
    // spinner left of the busy words
    BtnBusy: { flexDirection: 'row', gap: 6 },
    BtnOff: { opacity: 0.7 },
    BtnText: { color: t.action, fontSize: 14, fontWeight: '600' },
    BtnText__primary: { color: t.onAccent },
    Icon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
  }),
)

const answerFailed = (err: unknown) =>
  ctx.chat.actionFailed(
    intlDebug`Couldn’t answer the web chat`,
    err,
    intl`A colleague may have answered it first, or the connection dropped. Check the list, then try again.`,
  )

export const WebchatItem: FC<{
  data: Conference
}> = observer(({ data }) => {
  const css = getCss()
  const t = ctx.theme.t
  const messages = ctx.chat.getMessagesByThreadId(data.conf_id)
  const isEnabledAnswer =
    data.conf_status === Constants.CONF_STATUS_INVITED_WEBCHAT
  const isEnabledJoin = data.conf_status === Constants.CONF_STATUS_INVITED
  const isDisplayClose = data.conf_status === Constants.CONF_STATUS_INACTIVE
  const last = messages[messages.length - 1]?.text || ''
  const userName = (id?: string) =>
    (id && (ctx.contact.getUcUserById(id)?.name || id)) || ''
  const assigned = userName(data.assigned?.user_id)
  const sub = [
    isEnabledJoin
      ? intl`Invited by ${userName(data.from?.user_id)}`
      : isDisplayClose
        ? intl`Closed`
        : isEnabledAnswer
          ? ''
          : assigned,
    last,
  ]
    .filter(s => !!s)
    .join(' · ')

  // board chat-webchat-answer-failed: the thread opens only when Answer / Join worked,
  // else one alert says so and the list stays (a colleague may have it now)
  // board chat-webchat-answer-busy: the button spins with 'Answering…' and takes no
  // second tap until UC answers (same for Join: 'Joining…')
  const [busy, setBusy] = useState<'' | 'answer' | 'join'>('')
  const answerPress = useCallback(() => {
    setBusy('answer')
    ctx.uc
      .answerWebchatConference(data.conf_id)
      .then(() => ctx.nav.goToPageChatGroupDetail({ groupId: data.conf_id }))
      .catch(answerFailed)
      // not .finally(): undefined in the release Promise (tap threw 'undefined is not a function')
      .then(() => setBusy(''))
  }, [data.conf_id])

  const showPress = useCallback(() => {
    ctx.nav.goToPageChatGroupDetail({ groupId: data.conf_id })
  }, [data.conf_id])

  const joinPress = useCallback(() => {
    setBusy('join')
    ctx.uc
      .joinWebchatConference(data.conf_id)
      .then(() => ctx.nav.goToPageChatGroupDetail({ groupId: data.conf_id }))
      .catch(answerFailed)
      // not .finally(): undefined in the release Promise (tap threw 'undefined is not a function')
      .then(() => setBusy(''))
  }, [data.conf_id])

  const closePress = useCallback(() => {
    ctx.chat.removeWebchatItem(data.conf_id)
  }, [data.conf_id])

  return (
    <RnTouchableOpacity onPress={showPress} style={css.Row}>
      <View style={[css.Av, isDisplayClose && css.Off]}>
        <RnIcon path={mdiWeb} color={t.action} size={20} />
      </View>
      <View style={[css.Txt, isDisplayClose && css.Off]}>
        <RnText singleLine style={css.Name}>
          {data.webchatinfo?.profinfo_formatted || data.subject || ''}
        </RnText>
        {!!sub && (
          <RnText singleLine style={css.Sub}>
            {sub}
          </RnText>
        )}
      </View>
      {isEnabledAnswer ? (
        <>
          {busy !== 'answer' && (
            <View style={css.Tag}>
              <RnIcon
                path={mdiClockOutline}
                size={12}
                color={css.TagText.color}
                style={{ flexGrow: 0 }}
              />
              <Duration style={css.TagText}>{data.created_tstamp}</Duration>
            </View>
          )}
          <RnTouchableOpacity
            disabled={!!busy}
            onPress={answerPress}
            style={[
              css.Btn,
              css.Btn__primary,
              css.BtnBusy,
              busy === 'answer' && css.BtnOff,
            ]}
          >
            {busy === 'answer' && (
              <ActivityIndicator
                size={16}
                color={css.BtnText__primary.color}
              />
            )}
            <RnText style={[css.BtnText, css.BtnText__primary]}>
              {busy === 'answer' ? intl`Answering…` : intl`Answer`}
            </RnText>
          </RnTouchableOpacity>
        </>
      ) : isEnabledJoin ? (
        <RnTouchableOpacity
          disabled={!!busy}
          onPress={joinPress}
          style={[css.Btn, css.BtnBusy]}
        >
          {busy === 'join' && (
            <ActivityIndicator size={16} color={css.BtnText.color} />
          )}
          <RnText style={css.BtnText}>
            {busy === 'join' ? intl`Joining…` : intl`Join`}
          </RnText>
        </RnTouchableOpacity>
      ) : isDisplayClose ? (
        <RnTouchableOpacity
          accessibilityLabel={intl`Remove`}
          onPress={closePress}
          style={css.Icon}
        >
          <RnIcon path={mdiClose} color={t.text3} size={20} />
        </RnTouchableOpacity>
      ) : (
        <RnIcon
          path={mdiChevronRight}
          color={t.text3}
          size={20}
          style={{ flexGrow: 0 }}
        />
      )}
    </RnTouchableOpacity>
  )
})
