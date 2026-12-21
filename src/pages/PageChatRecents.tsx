import { orderBy, uniqBy } from 'lodash'
import { observer } from 'mobx-react'
import { Component } from 'react'

import { mdiAccountMultiplePlusOutline } from '#/assets/icons'
import type { UcMessageLog } from '#/brekekejs'
import { Constants } from '#/brekekejs/ucclient'
import { mdiForumOutline } from '#/components/chatConfig'
import { ChatInviteRow } from '#/components/ChatInviteRow'
import { ListUsers } from '#/components/ChatListUsers'
import { SectionTitle } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import type { ChatGroup, ChatMessage } from '#/stores/chatStore'
import type { UcUser } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { arrToMap } from '#/utils/arrToMap'
import {
  lastPreviewMessage,
  liveGroupIds,
  previewKind,
  userThreadIds,
  withSender,
} from '#/utils/chatPreview'
import { filterTextOnly, formatChatContent } from '#/utils/formatChatContent'
import { jsonStable } from '#/utils/jsonStable'

@observer
export class PageChatRecents extends Component {
  getLastChat = (id: string) =>
    // design chat-list: the last message whatever it is (text, call, photo, file)
    lastPreviewMessage(ctx.chat.getMessagesByThreadId(id)) ||
    ({} as ChatMessage)

  saveLastChatItem = async (
    arr: {
      id: string
      name: string
      text: string
      type: number
      group: boolean
      unread: boolean
      created: string
    }[],
  ) => {
    // not show other message content type different than normal text chat
    const arr2 = [...arr].filter(c => c?.created || c?.group)
    while (arr2.length > 20) {
      arr2.pop()
    }
    const d = await ctx.auth.getCurrentDataAsync()
    if (d && jsonStable(arr2) !== jsonStable(d.recentChats)) {
      d.recentChats = arr2
      ctx.account.saveAccountsToLocalStorageDebounced()
    }
  }
  handleGroupSelect = async (groupId: string) => {
    ctx.chat.handleMoveToChatGroupDetail(groupId)
  }

  render() {
    const webchatInactive = ctx.chat.groups.filter(
      gr =>
        gr.webchat && gr.webchat.conf_status !== Constants.CONF_STATUS_JOINED,
    )

    const groupById = arrToMap(ctx.chat.groups, 'id', (g: ChatGroup) => g) as {
      [k: string]: ChatGroup
    }
    const userById = arrToMap(ctx.contact.ucUsers, 'id', (u: UcUser) => u) as {
      [k: string]: UcUser
    }

    const ca = ctx.auth.getCurrentAccount()
    const d = ctx.auth.getCurrentData()
    if (!d && ca) {
      // trigger async update
      ctx.account.findDataWithDefault(ca)
    }
    // a group id is never a 1:1 thread (an empty key made the row flip after a restart)
    const threadIds = userThreadIds(
      ctx.chat.threadIdsOrderedByRecent,
      ctx.chat.groups.map(g => g.id),
      d?.recentChats,
    )
    const groupIds = liveGroupIds(
      ctx.chat.groups.filter(gr => gr.jointed).map(gr => gr.id),
      id => this.getLastChat(id).created,
      d?.recentChats,
    )
    const recentFromStorage =
      d?.recentChats.filter(
        c => groupIds.indexOf(c.id) < 0 && threadIds.indexOf(c.id) < 0,
      ) || []
    type WithThreadId = {
      threadId: string
    }
    type ChatFromStorage = (typeof recentFromStorage)[0] & WithThreadId
    type ChatWithThreadId = ChatMessage & WithThreadId

    const recentGroups = recentFromStorage.filter(
      c => c.group,
    ) as any as ChatWithThreadId[]
    recentGroups.push(
      ...groupIds.map(id => ({ ...this.getLastChat(id), threadId: id })),
    )

    const recentUsers = recentFromStorage.filter(
      c => !c.group,
    ) as any as ChatWithThreadId[]
    recentUsers.push(
      ...threadIds.map(id => ({ ...this.getLastChat(id), threadId: id })),
    )

    const fn = (group: boolean) => (c0: ChatWithThreadId) => {
      const c = c0 as any as ChatFromStorage

      const id = typeof c.group === 'boolean' ? c.id : c.threadId
      const x = (group ? groupById : userById)[id] as {
        name: string
      }
      const name: string = x?.name || c.name || ''
      let unread = ctx.chat.getThreadConfig(id).isUnread
      if (typeof unread !== 'boolean') {
        unread = c.unread || false
      }
      // check webchat inactive
      const isWebchat = ctx.chat.isWebchat(id)
      const isWebchatJoined = ctx.chat.isWebchatJoined(id)
      if (isWebchat && !isWebchatJoined) {
        unread = true
      }
      const kind = previewKind(c)
      const creator = (c0 as ChatMessage).creator
      const base =
        kind === 'photo'
          ? intl`Photo`
          : kind === 'video'
            ? intl`Video`
            : formatChatContent({ ...c, creatorId: creator }).text
      // a row kept from storage already has its words; a live group message gets the sender
      const text =
        group && !isWebchat && typeof c.group !== 'boolean' && creator
          ? withSender(
              base,
              userById[creator]?.name,
              creator === ctx.uc.me()?.id,
            )
          : base

      return {
        id,
        name,
        text,
        // the preview is plain words now, kept as a text item
        type: kind ? 1 : c.type || (c as any as UcMessageLog).ctype,
        group: !!group,
        unread,
        created: c.created,
      }
    }
    let arr = [...recentGroups.map(fn(true)), ...recentUsers.map(fn(false))]

    arr = filterTextOnly(arr)
    arr = uniqBy(arr, 'id')
    const arrMap = arr.reduce(
      (m, c) => {
        m[c.id] = true
        return m
      },
      {} as { [k: string]: boolean },
    )

    filterTextOnly(d?.recentChats).forEach(c => {
      if (!arrMap[c.id]) {
        arr.push(c)
      }
    })

    // don't display webchat
    arr = arr.filter(c => !webchatInactive.some(gr => gr.id === c.id))

    // when anyItem changes page will be render again => don't need timeout
    this.saveLastChatItem(arr)

    arr = orderBy(arr, ['created', 'name']).reverse()

    const inviteIds = ctx.chat.inviteIds

    return (
      <Layout
        description={intl`UC recent active chat`}
        dropdown={[
          {
            label: intl`Create group chat`,
            icon: mdiAccountMultiplePlusOutline,
            onPress: ctx.nav.goToPageChatGroupCreate,
          },
        ]}
        menu='contact'
        subMenu='chat'
        // one title for every Contacts tab, like Colleagues and Phonebook
        title={intl`Contacts`}
      >
        {!!inviteIds.length && (
          <SectionTitle
            title={intl`Invites`}
            count={intl`(${inviteIds.length})`}
          />
        )}
        {inviteIds.map(id => (
          <ChatInviteRow key={id} id={id} />
        ))}
        {!!inviteIds.length && !!arr.length && (
          <SectionTitle title={intl`Chats`} />
        )}
        {!arr.length && !inviteIds.length && (
          <EmptyState
            icon={mdiForumOutline}
            title={intl`No chats yet`}
            help={intl`Chats with colleagues show here.`}
          />
        )}
        <ListUsers
          recents={arr}
          groupById={groupById}
          onGroupSelect={this.handleGroupSelect}
          userById={userById}
          onUserSelect={id => ctx.nav.goToPageChatDetail({ buddy: id })}
        />
      </Layout>
    )
  }
}
