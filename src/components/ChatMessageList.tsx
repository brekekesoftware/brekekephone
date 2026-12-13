import { sortBy, uniqBy } from 'lodash'
import { observer } from 'mobx-react'
import moment from 'moment'
import type { ComponentProps, FC } from 'react'
import { Fragment } from 'react'
import { StyleSheet, View } from 'react-native'

import { formatDateSemantic } from '#/components/chatConfig'
import { Message } from '#/components/ChatMessage'
import { RnText } from '#/components/Rn'
import type { ChatMessage } from '#/stores/chatStore'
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
      lineHeight: 18,
    },
    Time__first: { marginTop: 0 },
    Name: {
      marginTop: 8,
      marginLeft: 12,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
  }),
)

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
              <RnText style={[css.Time, !i && css.Time__first]}>{time}</RnText>
            )}
            {showName && (
              <RnText singleLine style={css.Name}>
                {c.creatorName}
              </RnText>
            )}
            <Message
              {...(c as unknown as ComponentProps<typeof Message>)}
              acceptFile={acceptFile}
              rejectFile={rejectFile}
            />
          </Fragment>
        )
      })}
    </View>
  )
})
