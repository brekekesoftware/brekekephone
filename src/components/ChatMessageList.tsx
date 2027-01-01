import { sortBy, uniqBy } from 'lodash'
import { observer } from 'mobx-react'
import moment from 'moment'
import type { ComponentProps, FC, ReactNode } from 'react'
import { Fragment } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiAlertCircleOutline } from '#/assets/icons'
import { formatDateSemantic, mdiArrowDown } from '#/components/chatConfig'
import { Message } from '#/components/ChatMessage'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { isAndroid } from '#/config'
import type { ChatMessage } from '#/stores/chatStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { chatTime } from '#/utils/chatDay'
import { isSameChatRun } from '#/utils/chatTimeRun'

const getCss = themed(t =>
  StyleSheet.create({
    // design .msgs: bubbles 8 px apart, 12/16 px around, pushed to the bottom
    List: {
      flexGrow: 1,
      justifyContent: 'flex-end',
      paddingVertical: 12,
      paddingHorizontal: 16,
    },
    Time: {
      alignSelf: 'center',
      marginTop: 8,
      color: t.text3,
      fontSize: 12,
      lineHeight: 17,
      // Android draws the time line 0.7 pt low (A68)
      ...(isAndroid ? { top: -0.7 } : null),
    },
    Time__first: { marginTop: 0 },
    // design .wait: a spinner and 'Loading messages…' where the messages will show
    Wait: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingBottom: 64,
    },
    WaitText: { color: t.text2, fontSize: 16 },
    // design .more-l: 'Load earlier messages' in the action colour over the first message
    More: {
      alignSelf: 'center',
      height: 32,
      paddingHorizontal: 12,
      justifyContent: 'center',
    },
    MoreText: { color: t.action, fontSize: 14, fontWeight: '600' },
    // board chat-load-earlier-busy (.more-l.wait): spinner + one quiet line
    MoreWait: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    MoreWaitText: { color: t.text2, fontSize: 14 },
    // design .lfail (chat-load-failed-some): warn icon, quiet words, Retry in the action colour
    Fail: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
    },
    FailText: { color: t.text2, fontSize: 14 },
    FailRetry: { height: 32, paddingHorizontal: 4, justifyContent: 'center' },
    Start: {
      alignSelf: 'center',
      color: t.text3,
      fontSize: 12,
      lineHeight: 17,
    },
    // design .newpill: '1 new message' over the box, tap to jump down
    Pill: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 32,
      marginVertical: 4,
      paddingLeft: 10,
      paddingRight: 14,
      borderRadius: 16,
      backgroundColor: t.accentWeak,
    },
    PillText: { color: t.action, fontSize: 14, fontWeight: '600' },
    Name: {
      marginTop: 8,
      marginLeft: 12,
      color: t.text3,
      fontSize: 12,
      lineHeight: 17,
    },
  }),
)

export const pillHeight = 40

export const ChatLoading = observer(() => {
  const css = getCss()
  return (
    <View style={css.Wait}>
      <ActivityIndicator color={ctx.theme.t.action} />
      <RnText style={css.WaitText}>{intl`Loading messages…`}</RnText>
    </View>
  )
})

export const ChatLoadEarlier = observer(
  (p: { loading: boolean; onPress(): void }) => {
    const css = getCss()
    return (
      <RnTouchableOpacity
        onPress={p.loading ? undefined : p.onPress}
        style={[css.More, p.loading && css.MoreWait]}
      >
        {p.loading ? (
          <>
            <ActivityIndicator size='small' color={ctx.theme.t.action} />
            <RnText style={css.MoreWaitText}>
              {intl`Loading earlier messages…`}
            </RnText>
          </>
        ) : (
          <RnText style={css.MoreText}>{intl`Load earlier messages`}</RnText>
        )}
      </RnTouchableOpacity>
    )
  },
)

// design chat-load-failed-some: messages on the phone stay; the earlier ones could not load
// newest: the first load failed with saved messages on screen, so the newest may be missing
export const ChatLoadFailed = observer(
  (p: { onRetry(): void; newest?: boolean }) => {
    const css = getCss()
    return (
      <View style={css.Fail}>
        <RnIcon
          path={mdiAlertCircleOutline}
          color={ctx.theme.t.warn}
          size={16}
          style={{ flexGrow: 0 }}
        />
        <RnText style={css.FailText}>
          {p.newest
            ? intl`New messages could not load.`
            : intl`Earlier messages could not load.`}
        </RnText>
        <RnTouchableOpacity onPress={p.onRetry} style={css.FailRetry}>
          <RnText style={css.MoreText}>{intl`Try again`}</RnText>
        </RnTouchableOpacity>
      </View>
    )
  },
)

export const ChatStart = observer(() => (
  <RnText style={getCss().Start}>{intl`Start of the chat`}</RnText>
))

export const ChatNewPill = observer((p: { count: number; onPress(): void }) => {
  const css = getCss()
  return (
    <RnTouchableOpacity onPress={p.onPress} style={css.Pill}>
      <RnIcon
        path={mdiArrowDown}
        size={16}
        color={css.PillText.color}
        style={{ flexGrow: 0 }}
      />
      <RnText style={css.PillText}>
        {p.count > 1 ? intl`${p.count} new messages` : intl`1 new message`}
      </RnText>
    </RnTouchableOpacity>
  )
})

// a new time line when the day changes or 10 min pass: today shows only the time
const timeLabel = (created: number, prev?: number) => {
  if (isSameChatRun(created, prev)) {
    return ''
  }
  const d = moment(created)
  const time = chatTime(created)
  return d.isSame(moment(), 'day')
    ? time
    : `${formatDateSemantic(created)} ${time}`
}

export const MessageList: FC<{
  acceptFile: Function
  list: ChatMessage[]
  loadMore: Function
  rejectFile: Function
  resolveChat: Function
  isGroupChat?: boolean
  // 1:1 chat: who my waiting file waits for (board chat-file-wait)
  peerName?: string
  // shown right above the first message, e.g. 'Start of the chat'
  head?: ReactNode
}> = observer(p => {
  const { acceptFile, rejectFile, resolveChat, isGroupChat } = p
  let { list } = p
  // TODO: unique and sort right after fetching
  if (!Array.isArray(list)) {
    list = []
  }
  list = uniqBy(list, 'id')
  list = sortBy(list, 'created')
  const css = getCss()
  return (
    <View style={css.List}>
      {p.head}
      {list.map((m, i) => {
        const prev = list[i - 1] as ChatMessage | undefined
        const time = timeLabel(m.created, prev?.created)
        const c = resolveChat(m.id) as ChatMessage & {
          creatorName: string
          createdByMe: boolean
        }
        const showName =
          isGroupChat &&
          !c.createdByMe &&
          (!!time || prev?.creator !== m.creator)
        return (
          <Fragment key={m.id}>
            {!!time && (
              <RnText style={[css.Time, !i && !p.head && css.Time__first]}>
                {time}
              </RnText>
            )}
            {showName && (
              <RnText singleLine style={css.Name}>
                {c.creatorName}
              </RnText>
            )}
            <Message
              {...(c as unknown as ComponentProps<typeof Message>)}
              acceptFile={acceptFile}
              peerName={p.peerName}
              rejectFile={rejectFile}
            />
          </Fragment>
        )
      })}
    </View>
  )
})
