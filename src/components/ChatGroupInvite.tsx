import { sortBy } from 'lodash'
import { action, observable } from 'mobx'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { Component } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { formatDateTimeSemantic } from '#/components/chatConfig'
import { PeerAvatar } from '#/components/PeerAvatar'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnStacker } from '#/stores/RnStacker'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { filterTextOnly } from '#/utils/formatChatContent'
import { inviteBannerTitle } from '#/utils/groupInvite'

// design .notify.inline (base.css, custom.html): a card under the status bar, 0.5rem from
// the sides, 0.75rem padding (1rem on the left), the style's card colour and big radius,
// a soft deep shadow; face, name in 600, one quiet line under it
const css = StyleSheet.create({
  Card: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 8,
    marginTop: 8,
    padding: 12,
    paddingLeft: 16,
    shadowColor: 'black',
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
    zIndex: 40,
  },
  Info: {
    flex: 1,
    minWidth: 0,
  },
  NameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  Name: {
    flex: 1,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
  },
  Time: {
    marginLeft: 8,
    fontSize: 12,
    lineHeight: 16,
  },
  Sub: {
    fontSize: 14,
    lineHeight: 20,
  },
  // design chat-notice: Decline is a word, not an x; Decline and Join sit under the words
  Invite: { flexDirection: 'column', alignItems: 'stretch' },
  InviteHead: { flexDirection: 'row', alignItems: 'center' },
  Pair: { flexDirection: 'row', gap: 8, marginTop: 12 },
  Btn: {
    height: 36,
    paddingHorizontal: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  BtnLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
})
const cardShape = () => ({
  backgroundColor: ctx.theme.t.cardBg,
  borderRadius: ctx.theme.t.radiusLg,
})

const Notify: FC<{
  id: string
  type: string
  name: string
  inviter: string
  reject: Function
  accept: Function
  loading: boolean
}> = observer(p => {
  if (!p.type) {
    return null
  }
  const t = ctx.theme.t
  return (
    <View style={[css.Card, css.Invite, cardShape()]}>
      <View style={css.InviteHead}>
        <PeerAvatar name={p.name} group size={40} />
        <View style={css.Info}>
          <RnText numberOfLines={1} style={[css.Name, { color: t.text }]}>
            {p.name}
          </RnText>
          <RnText numberOfLines={2} style={[css.Sub, { color: t.text3 }]}>
            {p.inviter
              ? intl`${p.inviter} invited you to a group chat`
              : intl`You are invited to a group chat`}
          </RnText>
        </View>
      </View>
      <View style={css.Pair}>
        <RnTouchableOpacity
          style={[
            css.Btn,
            { borderRadius: t.btnRadius, borderColor: t.lineStrong },
            p.loading && { opacity: 0.4 },
          ]}
          onPress={() => p.reject(p.id)}
          // board chat-notice-join-busy: Decline is off while Join runs
          disabled={p.loading}
        >
          <RnText style={[css.BtnLabel, { color: t.action }]}>
            {intl`Decline`}
          </RnText>
        </RnTouchableOpacity>
        <RnTouchableOpacity
          style={[
            css.Btn,
            {
              borderRadius: t.btnRadius,
              borderColor: t.accent,
              backgroundColor: t.accent,
            },
          ]}
          onPress={() => p.accept(p.id)}
          disabled={p.loading}
        >
          {p.loading && <ActivityIndicator size='small' color={t.onAccent} />}
          <RnText style={[css.BtnLabel, { color: t.onAccent }]}>
            {p.loading ? intl`Joining…` : intl`Join`}
          </RnText>
        </RnTouchableOpacity>
      </View>
    </View>
  )
})

@observer
export class ChatGroupInvite extends Component {
  // the group whose Join runs now (one card spins, not all)
  @observable accessor joiningId = ''

  formatGroup = (group: string) => {
    const { id, inviter, name } = ctx.chat.getGroupById(group) || {}
    const inviterName = ctx.contact.getUcUserById(inviter)?.name
    return {
      id,
      name: inviteBannerTitle(name, inviterName) || intl`Group chat`,
      inviter: inviterName || inviter,
    }
  }
  // TODO: rejected but existed in chat home => error when click
  reject = (group: string) => {
    ctx.uc
      .leaveChatGroup(group)
      .then(this.onRejectSuccess)
      .catch(this.onRejectFailure)
  }
  onRejectSuccess = (res: { id: string }) => {
    ctx.chat.removeGroup(res.id)
  }
  onRejectFailure = (err: Error) => {
    ctx.chat.actionFailed(intlDebug`Couldn’t decline the invitation`, err)
  }
  accept = (group: string) => {
    this.joiningId = group
    ctx.uc
      .joinChatGroup(group)
      .then(this.onAcceptSuccess)
      .catch(this.onAcceptFailure)
  }
  onAcceptSuccess = () => {
    this.joiningId = ''
  }
  // before: a failed Join kept the buttons off for good
  onAcceptFailure = (err: Error) => {
    this.joiningId = ''
    ctx.chat.actionFailed(intlDebug`Couldn’t join the group`, err)
  }

  render() {
    return ctx.chat.groups
      .filter(gr => !gr.webchat && !gr.jointed)
      .map(gr => gr.id)
      .map(group => (
        <Notify
          key={group}
          {...this.formatGroup(group)}
          accept={this.accept}
          reject={this.reject}
          type='inviteChat'
          loading={this.joiningId === group}
        />
      ))
  }
}

@observer
export class UnreadChatNoti extends Component {
  @observable accessor unreadChat:
    | null
    | {
        id: string
        isGroup: boolean
        lastMessage: {
          text?: string
          created: number
        }
      }
    | undefined = null

  alreadyShowNoti: { [k: string]: boolean } = {}
  prevLastMessageId = ''
  prevUnreadChatTimeoutId = 0

  componentDidMount() {
    this.updateLatestUnreadChat()
  }

  componentDidUpdate = () => {
    this.updateLatestUnreadChat()
  }

  updateLatestUnreadChat = () => {
    if (this.unreadChat) {
      return
    }
    let unreadChats = Object.entries(ctx.chat.threadConfig)
      .filter(
        ([k, c]) =>
          c.isUnread &&
          filterTextOnly(ctx.chat.getMessagesByThreadId(k)).length,
      )
      .map(([k, c]) => {
        const arr = filterTextOnly(ctx.chat.getMessagesByThreadId(k))
        return {
          ...c,
          lastMessage: arr[arr.length - 1],
        }
      })
      .filter(
        c =>
          !this.alreadyShowNoti[c.lastMessage.id] &&
          c.lastMessage.id !== this.prevLastMessageId,
      )
    unreadChats.forEach(c => {
      this.alreadyShowNoti[c.lastMessage.id] = true
    })
    //
    unreadChats = unreadChats.filter(c => {
      const s = RnStacker.stacks[RnStacker.stacks.length - 1] as any as {
        name: string
        buddy: string
        groupId: string
      }
      const isWebchat = ctx.chat.isWebchat(c.id)
      const isWebchatJoined = ctx.chat.isWebchatJoined(c.id)

      if (!s) {
        return true
      }
      if (isWebchat && !isWebchatJoined) {
        return false
      }

      // always show chat message notifications when in call manage screen
      if (ctx.call.inPageCallManage) {
        return true
      }

      const { name, buddy, groupId } = s

      if (name === 'PageChatRecents') {
        return false
      }
      if (name === 'PageChatDetail' && !c.isGroup && buddy === c.id) {
        return false
      }
      if (name === 'PageChatGroupDetail' && c.isGroup && groupId === c.id) {
        return false
      }

      return true
    })
    //
    unreadChats = sortBy(unreadChats, 'lastMessage.created')
    const latestUnreadChat = unreadChats[unreadChats.length - 1]
    if (!latestUnreadChat) {
      return
    }
    //
    this.unreadChat = latestUnreadChat
    this.prevLastMessageId = latestUnreadChat.lastMessage.id
    this.prevUnreadChatTimeoutId = BackgroundTimer.setTimeout(this.clear, 5000)
  }
  @action clear = () => {
    if (this.prevUnreadChatTimeoutId) {
      BackgroundTimer.clearTimeout(this.prevUnreadChatTimeoutId)
      this.prevUnreadChatTimeoutId = 0
    }
    this.unreadChat = null
  }
  onUnreadPress = () => {
    if (!this.unreadChat) {
      return
    }
    const { id, isGroup } = this.unreadChat
    this.clear()
    return isGroup
      ? ctx.nav.goToPageChatGroupDetail({ groupId: id })
      : ctx.nav.goToPageChatDetail({ buddy: id })
  }

  componentWillUnmount = () => {
    this.clear()
  }

  render() {
    Object.values(ctx.chat.threadConfig).forEach(c => {
      Object.values(c).forEach(v2 => {
        void v2
      })
    })
    Object.values(ctx.chat.messagesByThreadId).forEach(c => {
      c.forEach(v2 => {
        void v2.id
      })
    })
    void RnStacker.stacks[RnStacker.stacks.length - 1]
    if (!this.unreadChat) {
      return null
    }
    const {
      id,
      lastMessage: { text, created },
      isGroup,
    } = this.unreadChat
    const t = ctx.theme.t
    const u: { name?: string; avatar?: string } | undefined = isGroup
      ? ctx.chat.getGroupById(id)
      : ctx.contact.getUcUserById(id)
    const name = u?.name || id
    return (
      <RnTouchableOpacity
        style={[css.Card, cardShape()]}
        onPress={this.onUnreadPress}
      >
        <PeerAvatar
          name={name}
          avatar={isGroup ? undefined : u?.avatar}
          group={isGroup}
          size={40}
        />
        <View style={css.Info}>
          <View style={css.NameRow}>
            <RnText numberOfLines={1} style={[css.Name, { color: t.text }]}>
              {name}
            </RnText>
            <RnText style={[css.Time, { color: t.text3 }]}>
              {Date.now() - Number(new Date(created)) < 60000
                ? intl`now`
                : formatDateTimeSemantic(created)}
            </RnText>
          </View>
          <RnText numberOfLines={1} style={[css.Sub, { color: t.text3 }]}>
            {text}
          </RnText>
        </View>
      </RnTouchableOpacity>
    )
  }
}
