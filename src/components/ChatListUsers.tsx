import { observer } from 'mobx-react'
import type { FC } from 'react'

import { formatDateTimeSemantic } from '#/components/chatConfig'
import { UserItem } from '#/components/ContactUserItem'
import { RnTouchableOpacity } from '#/components/Rn'
import type { ChatGroup } from '#/stores/chatStore'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

export const ListUsers: FC<{
  recents: {
    id: string
    name: string
    group: boolean
    text: string
    unread: boolean
    created: string
  }[]
  onGroupSelect: Function
  onUserSelect: (id: string) => void
  groupById: { [k: string]: object }
  userById: { [k: string]: object }
}> = observer(p => (
  <>
    {p.recents.map(({ id, name, group, text, unread, created }) => {
      // board chat-list-webchat-row: a joined web chat shows the visitor and the globe face
      //   like the Webchat tab, 'Webchat ·' before the last line, not a group '{visitor} - Webchat'
      const wc = group
        ? (p.groupById[id] as ChatGroup | undefined)?.webchat
        : undefined
      const visitor = wc?.webchatinfo?.profinfo_formatted || ''
      return (
        <RnTouchableOpacity
          key={id}
          onPress={() => (group ? p.onGroupSelect(id) : p.onUserSelect(id))} // TODO: group
        >
          <UserItem
            key={id}
            name={name || getPbxName({ partyNumber: id, preferPbxName: true })}
            {...(group ? p.groupById : p.userById)[id]}
            {...(wc
              ? {
                  webchat: true,
                  ...(visitor ? { name: visitor } : {}),
                  lastMessage: text
                    ? `${intl`Webchat`} · ${text}`
                    : intl`Webchat`,
                }
              : { lastMessage: text })}
            group={group}
            isRecentChat
            unread={unread || ctx.chat.getThreadConfig(id).isUnread}
            lastMessageDate={formatDateTimeSemantic(created)}
          />
        </RnTouchableOpacity>
      )
    })}
  </>
))
