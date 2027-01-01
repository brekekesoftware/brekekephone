import { sortBy } from 'lodash'
import { action, observable } from 'mobx'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import { formatDateTimeSemantic } from '#/components/chatConfig'
import { PeerAvatar } from '#/components/PeerAvatar'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnStacker } from '#/stores/RnStacker'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { filterTextOnly } from '#/utils/formatChatContent'
import { isStacked, tall } from '#/utils/largeFont'

// design .notify.inline (base.css, custom.html): a card under the status bar, 0.5rem from
// the sides, 0.75rem padding (1rem on the left), the style's card colour and big radius,
// a soft deep shadow; face, name in 600, one quiet line under it
const css = StyleSheet.create({
  Card: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 8,
    marginBottom: 8,
    padding: 12,
    paddingLeft: 16,
    shadowColor: 'black',
    shadowOpacity: 0.2,
    shadowRadius: 12,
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
  // design many-invites .av.g .nbadge: the count on the group face, top right, ringed in the card colour
  Badge: {
    position: 'absolute',
    // the board's ring is outside the 20 px disc (box-shadow 2px), so the box here is 24: a disc of the card colour
    // under the count, as a border lets a hairline of the count's colour out around it on iOS
    top: -6,
    // the face has a 12px gap on its right (PeerAvatar size), so 4 = 6px past the face, clear of the title
    right: 4,
    padding: 2,
    borderRadius: 12,
  },
  BadgeDisc: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  BadgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  // design chat-notice: Decline is a word, not an x; Decline and Join sit under the words
  Invite: { flexDirection: 'column', alignItems: 'stretch' },
  InviteHead: { flexDirection: 'row', alignItems: 'center' },
  Pair: { flexDirection: 'row', gap: 8, marginTop: 12 },
  // large font: View goes under the words
  Card__stacked: { flexWrap: 'wrap' },
  View__stacked: { width: '100%', marginLeft: 0, marginTop: 8 },
  Btn: {
    height: 36,
    // the board draws the edge inside its 14
    paddingHorizontal: 13,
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

const whoName = (id?: string) =>
  (id && (ctx.contact.getUcUserById(id)?.name || id)) || ''

// One top notice for new group invites: one invite = its own card, 3 or more in a burst =
// one card with the count. View (or a tap on the card) opens Contacts > Chat, Invites.
export const InviteNotice: FC = observer(() => {
  void RnStacker.stacks[RnStacker.stacks.length - 1]
  const s = RnStacker.stacks[RnStacker.stacks.length - 1] as
    { name: string } | undefined
  const ids = ctx.chat.inviteNoticeIds
  if (!ids.length || s?.name === 'PageChatRecents') {
    return null
  }
  const t = ctx.theme.t
  const groups = ids.map(id => ctx.chat.getGroupById(id)).filter(Boolean)
  const last = groups[groups.length - 1]
  const many = ids.length >= 3
  const inviters = Array.from(
    new Set(groups.map(g => g.inviter).filter(Boolean)),
  )
  const lastWho = whoName(last?.inviter)
  const lastName = last?.name || lastWho || intl`Group chat`
  let title: string
  let sub: string
  if (many) {
    title = intl`${ids.length} new group invites`
    const k = inviters.length - 1
    sub =
      k > 0
        ? intl`From ${whoName(inviters[0])} and ${k} more`
        : intl`Group chat invite`
  } else {
    title = lastWho ? intl`${lastWho} invited you to ${lastName}` : lastName
    sub = intl`Group chat invite`
  }
  const open = () => {
    ctx.chat.clearInviteNotice()
    ctx.nav.goToPageChatRecents()
  }
  return (
    <RnTouchableOpacity
      style={[css.Card, cardShape(), isStacked() && css.Card__stacked]}
      onPress={open}
      testID='invite-notice'
    >
      <View>
        <PeerAvatar name={lastName} group size={40} />
        {/* A55: board many-invites gav('group', 5): the count on the face */}
        {many && (
          <View
            style={[css.Badge, { backgroundColor: t.cardBg }]}
            testID='invite-notice-count'
          >
            <View style={[css.BadgeDisc, { backgroundColor: t.action }]}>
              <RnText style={[css.BadgeText, { color: t.onAccent }]}>
                {ids.length}
              </RnText>
            </View>
          </View>
        )}
      </View>
      <View style={css.Info}>
        <View style={css.NameRow}>
          <RnText numberOfLines={2} style={[css.Name, { color: t.text }]}>
            {title}
          </RnText>
          {/* A55: board many-invite puts 'now' after the sub line; many-invites beside the title */}
          {many && (
            <RnText style={[css.Time, { color: t.text3 }]}>{intl`now`}</RnText>
          )}
        </View>
        <RnText numberOfLines={1} style={[css.Sub, { color: t.text3 }]}>
          {many ? sub : `${sub} · ${intl`now`}`}
        </RnText>
      </View>
      <RnTouchableOpacity
        style={[
          css.Btn,
          tall(36, 4),
          {
            // design .notify: gap 0.75rem between the words and the button
            marginLeft: 12,
            // the 1 px border is part of the board's 14 px side padding
            paddingHorizontal: 13,
            borderRadius: t.btnRadius,
            borderColor: t.accent,
            backgroundColor: t.accent,
          },
          isStacked() && css.View__stacked,
        ]}
        onPress={open}
      >
        <RnText style={[css.BtnLabel, { color: t.onAccent }]}>
          {intl`View`}
        </RnText>
      </RnTouchableOpacity>
    </RnTouchableOpacity>
  )
})

export const ChatGroupInvite = InviteNotice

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
          {/* board chat-notice: the message wraps to a second line */}
          <RnText
            numberOfLines={2}
            keepLines={3}
            style={[css.Sub, { color: t.text3 }]}
          >
            {text}
          </RnText>
        </View>
      </RnTouchableOpacity>
    )
  }
}
