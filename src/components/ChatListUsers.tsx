import { observer } from 'mobx-react'
import type { FC } from 'react'
import { StyleSheet } from 'react-native'

import { formatDateTimeSemantic } from '#/components/chatConfig'
import { UserItem } from '#/components/ContactUserItem'
import { RnTouchableOpacity } from '#/components/Rn'
import { v } from '#/components/variables'
// import {intl} from '../stores/intl'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { pickChatName } from '#/utils/chatRules'

const css = StyleSheet.create({
  Unread: {
    backgroundColor: v.colors.primaryFn(0.5),
  },
})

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
        style={(unread || ctx.chat.getThreadConfig(id).isUnread) && css.Unread}
      >
        <UserItem
          key={id}
          name={
            group
              ? name
              : pickChatName({
                  phonebook: getPbxName({ partyNumber: id }),
                  uc: name,
                  id,
                })
          }
          {...(group ? p.groupById : p.userById)[id]}
          lastMessage={text}
          group={group}
          isRecentChat
          lastMessageDate={formatDateTimeSemantic(created)}
        />
      </RnTouchableOpacity>
    ))}
  </>
))
