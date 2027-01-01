import { action, observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import type { UcBuddy } from '#/brekekejs'
import { SectionTitle, UserItem } from '#/components/ContactUserItem'
import { Layout, LayoutFlatList } from '#/components/Layout'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ActivityIndicator } from '#/components/Spinner'
import { defaultTimeout } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnDropdown } from '#/stores/RnDropdown'
import { themed } from '#/stores/themeStore'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { isLarge } from '#/utils/largeFont'

const getCss = themed(t =>
  StyleSheet.create({
    // board .top: name field / help line under the title, the rule under them
    Top: {
      paddingBottom: 8,
      borderBottomWidth: t.topRule ? 1 : 0,
      borderBottomColor: t.line,
    },
    Help: {
      paddingHorizontal: 16,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
    Wait: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingBottom: 64,
    },
    WaitText: { color: t.text2, fontSize: 14, lineHeight: 20 },
  }),
)

@observer
export class PageContactGroupEdit extends Component<{
  groupName: string
  listItem: UcBuddy[]
}> {
  @observable accessor selectedUserItems: { [k: string]: UcBuddy } = {}

  state = {
    didMount: false,
  }
  componentDidMount() {
    this.props.listItem.forEach(u => {
      if (ctx.user.selectedUserIds[u.user_id]) {
        this.selectedUserItems[u.user_id] = u
      }
    })
    BackgroundTimer.setTimeout(
      () => this.setState({ didMount: true }),
      defaultTimeout,
    )
  }

  render() {
    const cs = getCss()
    const noneChosen = !Object.keys(this.selectedUserItems).length
    // large font: the fields over the list are its first row, so the list has room
    const large = isLarge()
    const { didMount } = this.state
    const top = (
      <>
        <View style={cs.Top}>
          <RnText style={cs.Help}>
            {intl`Check who is in this group.`}
            {noneChosen &&
              ` ${intl`Save needs at least one person. To drop the group, use Remove group in its ⋯ menu.`}`}
          </RnText>
        </View>
        <SectionTitle
          title={intl`Members`}
          count={intl`${Object.keys(this.selectedUserItems).length} chosen`}
        />
      </>
    )
    const wait = (
      <View style={cs.Wait}>
        <ActivityIndicator size='small' color={ctx.theme.t.action} />
        <RnText style={cs.WaitText}>{intl`Loading…`}</RnText>
      </View>
    )
    return (
      <Layout
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        noScroll
        topInList
        onBack={ctx.nav.backToPageContactEdit}
        backLabel={intl`Edit buddy list`}
        // board contacts-buddy-group-members-none: an empty group cannot be saved
        navRight={{
          label: intl`Save`,
          onPress: this.create,
          off: noneChosen,
        }}
        title={this.props.groupName}
        menu='contact'
        // the tab bar only, no Colleagues/Phonebook/Chat strip (like Edit buddy list)
        segment={[]}
        noTopRule
      >
        {!large && top}
        {large || didMount ? (
          <LayoutFlatList
            ListHeaderComponent={large ? top : undefined}
            ListEmptyComponent={large && !didMount ? wait : undefined}
            data={didMount ? ctx.user.dataListAllUser : []}
            renderItem={({ item, index }: { item: UcBuddy; index: number }) => (
              <RenderItem
                item={item}
                index={index}
                selectedUsers={this.selectedUserItems}
              />
            )}
            keyExtractor={item => item.user_id}
          />
        ) : (
          wait
        )}
      </Layout>
    )
  }

  @action selectUser = (item: UcBuddy) => {
    if (this.selectedUserItems[item.user_id]) {
      delete this.selectedUserItems[item.user_id]
    } else {
      this.selectedUserItems[item.user_id] = item
    }
  }

  create = () => {
    if (!Object.keys(this.selectedUserItems).length) {
      return
    }
    const listItemRemoved = this.props.listItem.filter(
      itm => !this.selectedUserItems[itm.user_id],
    )
    ctx.user.editGroup(
      this.props.groupName,
      listItemRemoved,
      this.selectedUserItems,
    )
    RnDropdown.setShouldUpdatePosition(true)
    ctx.nav.backToPageContactEdit()
  }
}

const RenderItem = observer(
  ({
    item,
    index,
    selectedUsers,
  }: {
    item: UcBuddy
    index: number
    selectedUsers: { [k: string]: UcBuddy }
  }) => {
    const selectUser = action((i: UcBuddy) => {
      if (selectedUsers[item.user_id]) {
        delete selectedUsers[item.user_id]
      } else {
        selectedUsers[item.user_id] = item
      }
    })
    return (
      <View key={`PageContactGroupEdit-${item.user_id}-${index}`}>
        <RnTouchableOpacity onPress={() => selectUser(item)}>
          <UserItem
            id={item.user_id}
            name={item.name || item.user_id}
            avatar={item.profile_image_url}
            isSelected={!!selectedUsers[item.user_id]}
            onSelect={() => selectUser(item)}
            isSelection
          />
        </RnTouchableOpacity>
      </View>
    )
  },
)
