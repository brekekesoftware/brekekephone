import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet } from 'react-native'

import { mdiAccountGroup, mdiCloudOffOutline } from '#/assets/icons'
import { UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout, LayoutFlatList } from '#/components/Layout'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import {
  BottomBtn,
  bottomBtnHeight,
  bottomBtnHelpHeight,
} from '#/pages/PageChatGroupCreate'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { isLarge } from '#/utils/largeFont'

// design chat-group-invite: one quiet help line, round ticks, "Invite (n)" at the bottom;
// chat-group-invite-empty: everyone is a member, so the empty state and no button
const getCss = themed(t =>
  StyleSheet.create({
    Help: {
      paddingHorizontal: 16,
      paddingBottom: 8,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
      // the help line belongs to the title; the design's .top rule is under it
      // (only the Brekeke style draws it)
      borderBottomWidth: t.topRule ? 1 : 0,
      borderBottomColor: t.line,
    },
  }),
)

@observer
export class PageChatGroupInvite extends Component<{
  groupId: string
}> {
  state = {
    selectedBuddy: {} as { [k: string]: boolean },
    footerHeight: 0,
  }

  render() {
    const gr = ctx.chat.getGroupById(this.props.groupId)
    const ids = ctx.contact.ucUsers.map(u => u.id).filter(this.isNotMember)
    const count = Object.values(this.state.selectedBuddy).filter(v => v).length
    const large = isLarge()
    const tick = intl`Tick at least one person to invite.`
    const help = (
      <RnText style={getCss().Help}>
        {intl`Colleagues not in this group yet.`}
        {/* large font: this line over the button left the list no room */}
        {large && !count && `\n${tick}`}
      </RnText>
    )
    return (
      <Layout
        {...(ids.length
          ? {
              fabRender: () => (
                // board chat-group-invite-none: 'Invite' off at 0, one line says why
                <BottomBtn
                  label={count ? intl`Invite (${count})` : intl`Invite`}
                  onPress={this.invite}
                  off={!count}
                  help={count || large ? undefined : tick}
                  onHeight={footerHeight => this.setState({ footerHeight })}
                />
              ),
              fabHeight:
                (large && this.state.footerHeight) ||
                bottomBtnHeight + (count || large ? 0 : bottomBtnHelpHeight),
            }
          : {})}
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        noScroll
        // with the help line the header has no rule of its own (board chat-group-invite);
        // the empty state keeps it
        noTopRule={!!ids.length}
        onBack={this.back}
        backLabel={gr?.name || ''}
        title={intl`Invite people`}
      >
        {!ctx.contact.ucUsers.length ? (
          // board chat-group-invite-nobody: the list did not come, so it is not 'everyone is in'
          <EmptyState
            icon={mdiCloudOffOutline}
            title={intl`Couldn’t load colleagues`}
            help={intl`The list of people to invite did not come. Check the connection, then try again.`}
            action={{
              label: intl`Try again`,
              onPress: this.reload,
              primary: true,
            }}
          />
        ) : !ids.length ? (
          <EmptyState
            icon={mdiAccountGroup}
            title={intl`Everyone is already in this group`}
            help={intl`All your colleagues are members of ${gr?.name || ''}, so there is no one to invite.`}
          />
        ) : (
          <>
            {!large && help}
            <LayoutFlatList
              // large font: the help line is the list's first row, so the list has room
              ListHeaderComponent={large ? help : undefined}
              data={ids}
              extraData={this.state.selectedBuddy}
              keyExtractor={id => id}
              renderItem={({ item: id }) => {
                const u = this.resolveBuddy(id)
                return (
                  <RnTouchableOpacity onPress={() => this.toggleBuddy(id)}>
                    <UserItem
                      id={id}
                      name={u?.name}
                      avatar={u?.avatar}
                      isSelection
                      checkRight
                      isSelected={!!this.state.selectedBuddy[id]}
                      onSelect={() => this.toggleBuddy(id)}
                    />
                  </RnTouchableOpacity>
                )
              }}
            />
          </>
        )}
      </Layout>
    )
  }
  // UC down: reconnect now (the list loads when UC is up, AuthUC.loadUsers); else read it again
  reload = () => {
    if (ctx.auth.ucState !== 'success') {
      ctx.auth.retryNow()
      return
    }
    ctx.contact.ucUsers = ctx.uc.getUsers()
  }
  isNotMember = (buddy: string) =>
    !ctx.chat.getGroupById(this.props.groupId).members?.includes(buddy)
  resolveBuddy = (buddy: string) => ctx.contact.getUcUserById(buddy)
  toggleBuddy = (buddy: string) => {
    let { selectedBuddy } = this.state
    selectedBuddy = {
      ...selectedBuddy,
      [buddy]: !selectedBuddy[buddy],
    }
    this.setState({
      selectedBuddy,
    })
  }

  invite = () => {
    const { selectedBuddy } = this.state
    const members = Object.keys(selectedBuddy).filter(k => selectedBuddy[k])
    // the button is off at 0 (board chat-group-invite-none)
    if (!members.length) {
      return
    }
    ctx.uc
      .inviteChatGroupMembers(this.props.groupId, members)
      .catch(this.onInviteFailure)
      .then(this.back)
  }
  onInviteFailure = (err: Error) => {
    ctx.chat.actionFailed(intlDebug`Couldn’t invite them`, err)
  }
  back = () => {
    ctx.nav.backToPageChatGroupDetail({ groupId: this.props.groupId })
  }
}
