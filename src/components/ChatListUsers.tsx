import { observer } from 'mobx-react'
import type { FC } from 'react'

import { formatDateTimeSemantic } from '#/components/chatConfig'
import { UserItem } from '#/components/ContactUserItem'
import { RnTouchableOpacity } from '#/components/Rn'
// import {intl} from '../stores/intl'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'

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
    {p.recents.map(({ id, name, group, text, unread, created }) => (
      <RnTouchableOpacity
        key={id}
        onPress={() => (group ? p.onGroupSelect(id) : p.onUserSelect(id))} // TODO: group
      >
        <UserItem
          key={id}
          name={name || getPbxName({ partyNumber: id, preferPbxName: true })}
          {...(group ? p.groupById : p.userById)[id]}
          lastMessage={text}
          group={group}
          isRecentChat
          unread={unread || ctx.chat.getThreadConfig(id).isUnread}
          lastMessageDate={formatDateTimeSemantic(created)}
        />
      </RnTouchableOpacity>
    ))}
  </>
))
