import { action, observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiAlert } from '#/assets/icons'
import type { UcBuddy } from '#/brekekejs'
import { SectionTitle, UserItem } from '#/components/ContactUserItem'
import { Layout, LayoutFlatList } from '#/components/Layout'
import { RnIcon, RnText, RnTextInput } from '#/components/Rn'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ActivityIndicator } from '#/components/Spinner'
import { defaultTimeout } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnDropdown } from '#/stores/RnDropdown'
import { themed } from '#/stores/themeStore'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { fieldFocus } from '#/utils/fieldFocus'
import { isLarge } from '#/utils/largeFont'

// the New entry field: name inside when empty, small above when typed
const getCss = themed(t =>
  StyleSheet.create({
    // board .top: name field / help line under the title, the rule under them
    Top: {
      paddingBottom: 8,
      borderBottomWidth: t.topRule ? 1 : 0,
      borderBottomColor: t.line,
    },
    Field: {
      minHeight: 56,
      marginHorizontal: 16,
      paddingHorizontal: 12,
      paddingVertical: 8,
      justifyContent: 'center',
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    // board contacts-buddy-group-new: the field being typed in shows it
    FieldIn: fieldFocus(t, 12, 8),
    // design .top .field.bad: a 1 pt red line inside (padding gives it back)
    FieldBad: {
      borderWidth: 1,
      borderColor: t.missed,
      paddingHorizontal: 11,
      paddingVertical: 7,
    },
    // design .ferr: a red line with the fix, right under the field
    Err: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
      marginHorizontal: 28,
    },
    // design .ferr svg: a 14 pt triangle next to the words (RnIcon has flex: 1)
    ErrIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 14, width: 14 },
    ErrText: { flex: 1, marginLeft: 4, color: t.missed, fontSize: 12 },
    Label: { color: t.text3, fontSize: 12, lineHeight: 17, marginBottom: 2 },
    Input: { color: t.text, fontSize: 16, lineHeight: 22, padding: 0 },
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
export class PageContactGroupCreate extends Component {
  @observable accessor selectedUserItems: { [k: string]: UcBuddy } = {}

  state = {
    name: '',
    didMount: false,
    typing: false,
    // the used name Create found: the line under the field says so
    dup: '',
  }
  componentDidMount() {
    BackgroundTimer.setTimeout(
      () => this.setState({ didMount: true }),
      defaultTimeout,
    )
  }

  render() {
    const cs = getCss()
    // large font: the fields over the list are its first row, so the list has room
    const large = isLarge()
    const { didMount } = this.state
    const top = (
      <>
        <View style={cs.Top}>
          <View
            style={[
              cs.Field,
              this.state.typing && cs.FieldIn,
              !!this.state.dup && cs.FieldBad,
            ]}
          >
            {!!this.state.name && (
              <RnText style={cs.Label}>{intl`Group name`}</RnText>
            )}
            <RnTextInput
              onChangeText={this.setName}
              onFocus={() => this.setState({ typing: true })}
              onBlur={() => this.setState({ typing: false })}
              placeholder={intl`Group name`}
              placeholderTextColor={cs.Label.color}
              style={cs.Input}
              value={this.state.name}
            />
          </View>
          {!!this.state.dup && (
            <View style={cs.Err}>
              <RnIcon
                path={mdiAlert}
                size={14}
                color={cs.ErrText.color}
                style={cs.ErrIcon}
              />
              <RnText style={cs.ErrText}>
                {intl`There is already a group named “${this.state.dup}”. Use another name.`}
              </RnText>
            </View>
          )}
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
        navRight={{
          label: intl`Create`,
          onPress: this.create,
          off: !this.state.name.trim() || !!this.state.dup,
        }}
        title={intl`New group`}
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

  setName = (name: string) =>
    this.setState({
      name,
      dup: '',
    })

  create = () => {
    const { name } = this.state

    if (!name.trim()) {
      RnAlert.error({
        message: intlDebug`Group name is required`,
      })
      return
    } else if (ctx.user.groups.some(group => group.name === name.trim())) {
      // design contacts-buddy-group-dup: a red line under the field, no sheet
      this.setState({ dup: name.trim() })
      return
    }
    // const selectedUsers = userStore.dataListAllUser.filter(
    //   u => this.selectedUsers[u.user_id],
    // )
    ctx.user.addGroup(name, this.selectedUserItems)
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
      if (selectedUsers[i.user_id]) {
        delete selectedUsers[item.user_id]
      } else {
        selectedUsers[i.user_id] = i
      }
    })
    return (
      <View key={`PageContactGroupCreate-${item.user_id}-${index}`}>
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
