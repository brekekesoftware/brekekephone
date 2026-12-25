import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect } from 'react'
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
}> = observer(p => {
  const userIds = p.recents
    .filter(r => !r.group)
    .map(r => r.id)
    .join(',')
  // the phonebook may not be loaded yet: fetch the contact of each chat user,
  // again when the PBX is back, as a lookup with no PBX finds nothing
  const pbxConnected = ctx.auth.pbxState === 'success'
  useEffect(() => {
    userIds.split(',').filter(Boolean).forEach(ctx.contact.updateContact)
  }, [userIds, pbxConnected])
  return (
    <>
      {p.recents.map(({ id, name, group, text, unread, created }) => (
        <RnTouchableOpacity
          key={id}
          onPress={() => (group ? p.onGroupSelect(id) : p.onUserSelect(id))} // TODO: group
          style={
            (unread || ctx.chat.getThreadConfig(id).isUnread) && css.Unread
          }
        >
          <UserItem
            key={id}
            {...(group ? p.groupById : p.userById)[id]}
            name={
              group
                ? name
                : pickChatName({
                    phonebook: getPbxName({ partyNumber: id }),
                    uc: name,
                    id,
                  })
            }
            lastMessage={text}
            group={group}
            isRecentChat
            lastMessageDate={formatDateTimeSemantic(created)}
          />
        </RnTouchableOpacity>
      ))}
    </>
  )
})
