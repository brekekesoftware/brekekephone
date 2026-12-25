import { observer } from 'mobx-react'
import type { FC, ReactElement } from 'react'
import { View } from 'react-native'

import type { UcBuddy } from '#/brekekejs'
import { UserItem } from '#/components/ContactUserItem'
import { LayoutFlatList } from '#/components/Layout'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ctx } from '#/stores/ctx'

type ContactListProps = {
  data: UcBuddy[]
  // large font: the page's fields over the list scroll with it
  header?: ReactElement
  empty?: ReactElement
}

export const ContactList: FC<ContactListProps> = observer(p => (
  // without flex the list grows past the page bottom: its last rows cannot be reached
  <View style={{ flex: 1 }}>
    <LayoutFlatList
      data={p.data}
      ListHeaderComponent={p.header}
      ListEmptyComponent={p.empty}
      renderItem={({ item }: { item: UcBuddy }) => <RenderItem item={item} />}
      keyExtractor={item => item.user_id}
    />
  </View>
))

const RenderItem = observer(({ item }: { item: UcBuddy }) => (
  <View key={item.user_id}>
    <RnTouchableOpacity
      onPress={() => ctx.user.selectUserId(item.user_id)}
      disabled={ctx.user.isSelectedAddAllUser}
    >
      <UserItem
        id={item.user_id}
        name={item.name || item.user_id}
        avatar={item.profile_image_url}
        disabled={ctx.user.isSelectedAddAllUser}
        isSelected={
          ctx.user.isSelectedAddAllUser ||
          ctx.user.selectedUserIds[item.user_id]
        }
        onSelect={() => ctx.user.selectUserId(item.user_id)}
        isSelection
      />
    </RnTouchableOpacity>
  </View>
))
