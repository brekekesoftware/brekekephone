import { reaction } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  TextInputSelectionChangeEventData,
} from 'react-native'
import { StyleSheet, View } from 'react-native'

import { mdiCloudOffOutline, mdiPhone, mdiVideo, mdiWeb } from '#/assets/icons'
import { Constants } from '#/brekekejs/ucclient'
import {
  emojiHeight,
  mdiAccountPlusOutline,
  mdiExitToApp,
  mdiForumOutline,
  numberOfChatsPerLoad,
} from '#/components/chatConfig'
import {
  ChatLoadEarlier,
  ChatLoadFailed,
  ChatLoading,
  ChatStart,
  MessageList,
} from '#/components/ChatMessageList'
import { EmojiPanel, homeInset } from '#/components/EmojiPanel'
import { EmptyState } from '#/components/EmptyState'
import {
  ChatInput,
  composeHeight,
  composeSize,
} from '#/components/FooterChatInput'
import { Layout } from '#/components/Layout'
import { RnText } from '#/components/Rn'
import { defaultTimeout, isWeb } from '#/config'
import type { ChatFile, ChatGroup, ChatMessage } from '#/stores/chatStore'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { arrToMap } from '#/utils/arrToMap'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { leaveRejoinable } from '#/utils/chatRules'
import { formatFileType } from '#/utils/formatFileType'
import { isLarge } from '#/utils/largeFont'
import { pickFile } from '#/utils/pickFile'
import { keepSentChatFile, saveBlob } from '#/utils/saveBlob'
import { saveBlobFile } from '#/utils/saveBlob.web'
import type { WebchatConf } from '#/utils/webchatThread'
import { webchatThread } from '#/utils/webchatThread'

// design-boards chat-webchat-ended (.wended): a closed web chat has one quiet
// line where the message box was
const css = StyleSheet.create({
  Ended: {
    height: composeHeight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
})

@observer
export class PageChatGroupDetail extends Component<{
  groupId: string
}> {
  get chatById() {
    return arrToMap(
      ctx.chat.getMessagesByThreadId(this.props.groupId),
      'id',
      (m: ChatMessage) => m,
    ) as { [k: string]: ChatMessage }
  }

  state = {
    target: '',
    loadingRecent: false,
    // design chat-load-failed: the history did not come (PBX/UC not reached)
    loadFailed: false,
    loadingMore: false,
    loadMoreFailed: false,
    editingText: '',
    blobFile: {
      url: '',
      fileType: '',
    },
    topic_id: '',
    emojiTurnOn: false,
    // large font: the message box grows with its text, so it is measured
    footerHeight: 0,
    emojiSearching: false,
  }

  numberOfChatsPerLoadMore = numberOfChatsPerLoad
  edittingTextEmoji = ''
  editingTextReplace = false

  private disposeBox?: () => void
  stopReload?: () => void
  componentDidMount() {
    // a box that grew covers the last message: stay at the end of the thread
    this.disposeBox = reaction(
      () => composeSize.height,
      () => {
        if (this.closeToBottom) {
          setTimeout(() => this.view?.scrollToEnd({ animated: false }), 50)
        }
      },
    )
    this.componentDidMountAsync()
    // UC is back: load again after a failed load; else UC sends only unread texts at
    //   sign-in, no file records, so a file sent while we were offline stays missing
    this.stopReload = reaction(
      () => ctx.auth.ucState,
      s => {
        if (s !== 'success' || this.state.loadingRecent) {
          return
        }
        if (this.state.loadFailed) {
          this.componentDidMountAsync()
        } else {
          this.reloadRecent()
        }
      },
    )
  }
  retryLoad = () => {
    this.componentDidMountAsync()
  }
  reloadRecent = () => {
    const { groupId } = this.props
    ctx.uc
      .getGroupChats(groupId, { max: numberOfChatsPerLoad })
      .then(chats => {
        const { isUnread } = ctx.chat.getThreadConfig(groupId)
        // only what is new, or the old messages ring and notify again
        const known = new Set(
          ctx.chat.getMessagesByThreadId(groupId).map(m => m.id),
        )
        ctx.chat.pushMessages(
          groupId,
          chats.filter(m => !known.has(m.id)),
          isUnread,
        )
      })
      .catch((err: Error) =>
        console.log('reloadRecent: failed to get recent chats', err),
      )
  }
  componentDidMountAsync = async () => {
    const { groupId } = this.props
    // read on open: the waits below can take 20 s, and the chat notice must go now
    ctx.chat.updateThreadConfig(groupId, true, {
      isUnread: false,
    })
    this.setState({ loadingRecent: true, loadFailed: false })
    // UC signs in only after the PBX: when the PBX does not answer, do not wait 10 s more for UC
    if (await ctx.auth.waitPbx()) {
      await ctx.auth.waitUc()
    }
    await ctx.uc
      .getGroupChats(groupId, {
        max: numberOfChatsPerLoad,
      })
      .then(chats => {
        ctx.chat.pushMessages(groupId, chats)
        // less than a page: nothing earlier, show 'Start of the chat' (board chat-group)
        if (chats.length < numberOfChatsPerLoad) {
          ctx.chat.updateThreadConfig(groupId, true, {
            allMessagesLoaded: true,
          })
        }
        BackgroundTimer.setTimeout(this.onContentSizeChange, defaultTimeout)
      })
      .catch((err: Error) => {
        // design chat-load-failed: say so on the page, no error sheet; when UC was not
        // signed in yet (PBX down, or a multi-account switch BUG-1256) it loads by itself once UC is in
        console.log('chat history not loaded:', err?.message)
        this.setState({ loadFailed: true })
      })
    this.setState({ loadingRecent: false })
    ctx.chat.updateThreadConfig(groupId, true, {
      isUnread: false,
    })
  }
  componentDidUpdate = () => {
    const { groupId } = this.props
    if (ctx.chat.getThreadConfig(groupId).isUnread) {
      ctx.chat.updateThreadConfig(groupId, false, {
        isUnread: false,
      })
    }
  }
  componentWillUnmount = () => {
    this.disposeBox?.()
    this.stopReload?.()
    if (isWeb) {
      const { topic_id } = this.state
      if (topic_id) {
        caches.delete(topic_id)
      }
    }
  }

  renderChatInput = () => (
    <View
      onLayout={
        isLarge()
          ? e => this.setState({ footerHeight: e.nativeEvent.layout.height })
          : undefined
      }
    >
      <ChatInput
        emojiOn={this.state.emojiTurnOn}
        onEmojiTurnOn={() =>
          this.setState({ emojiTurnOn: !this.state.emojiTurnOn })
        }
        onSelectionChange={this.onSelectionChange}
        onTextChange={this.setEditingText}
        onTextSubmit={this.submitEditingText}
        openFileRnPicker={() => pickFile(this.sendFile)}
        text={this.state.editingText}
      />
      {this.state.emojiTurnOn && (
        <View
          style={{
            height: emojiHeight(this.state.emojiSearching, homeInset),
          }}
        >
          <EmojiPanel
            onPick={this.emojiSelectFunc}
            onClose={this.closeEmoji}
            onSearching={this.setEmojiSearching}
          />
        </View>
      )}
    </View>
  )
  render() {
    const id = this.props.groupId
    const gr = ctx.chat.getGroupById(id)
    const { allMessagesLoaded } = ctx.chat.getThreadConfig(id)
    const { loadingMore, loadMoreFailed, loadingRecent, loadFailed } =
      this.state
    const chats = ctx.chat.getMessagesByThreadId(this.props.groupId)
    // a web chat shows the visitor like its Webchat list row (boards chat-webchat-*)
    const w = webchatThread(
      gr?.webchat as WebchatConf | undefined,
      gr?.name || '',
    )
    // right above the first message (board .bubs, pinned to the bottom); under a full
    // page there is nothing earlier, also when the history load failed
    const head = loadFailed ? (
      // design chat-load-failed-some
      <ChatLoadFailed onRetry={this.retryLoad} newest />
    ) : loadMoreFailed ? (
      // design chat-load-failed-some
      <ChatLoadFailed onRetry={this.loadMore} />
    ) : allMessagesLoaded ? (
      <ChatStart />
    ) : chats.length < numberOfChatsPerLoad ? null : (
      <ChatLoadEarlier loading={loadingMore} onPress={this.loadMore} />
    )

    const t = ctx.theme.t
    return (
      <Layout
        // like the 1:1 chat (design chat-call): name in the back row, call and
        // video call icons beside it; the ⋮ keeps only Invite and Leave
        noTitle
        noTopRule
        peer={{
          name: w.name,
          group: !w.webchat,
          icon: w.webchat ? mdiWeb : undefined,
        }}
        navIcons={
          w.calls
            ? [
                {
                  path: mdiPhone,
                  label: intl`Start voice call`,
                  onPress: this.callVoiceConference,
                },
                {
                  path: mdiVideo,
                  label: intl`Start video call`,
                  onPress: this.callVideoConference,
                },
              ]
            : undefined
        }
        containerOnContentSizeChange={this.onContentSizeChange}
        containerOnScroll={this.onScroll}
        fabRender={
          w.ended
            ? () => (
                <View
                  style={[
                    css.Ended,
                    {
                      backgroundColor: t.bg,
                      borderTopWidth: t.dividerStyle === 'dashed' ? 1 : 0,
                      borderStyle: t.dividerStyle,
                      borderColor: t.line,
                    },
                  ]}
                >
                  <RnText style={{ fontSize: 14, color: t.text3 }}>
                    {intl`This chat has ended.`}
                  </RnText>
                </View>
              )
            : this.renderChatInput
        }
        noEndSpace
        fabHeight={
          (isLarge() && this.state.footerHeight) ||
          composeSize.height +
            (this.state.emojiTurnOn && !w.ended
              ? emojiHeight(this.state.emojiSearching, homeInset)
              : 0)
        }
        containerRef={this.setViewRef}
        // a closed web chat has no menu (board chat-webchat-ended)
        dropdown={
          w.ended
            ? undefined
            : [
                {
                  icon: mdiAccountPlusOutline,
                  label: intl`Invite people`,
                  onPress: this.invite,
                },
                {
                  icon: mdiExitToApp,
                  label: w.webchat ? intl`Leave chat` : intl`Leave group`,
                  onPress: this.confirmLeave,
                  danger: true,
                },
              ]
        }
        onBack={ctx.nav.backToPageChatRecents}
        title={w.name}
      >
        {loadingRecent ? (
          <ChatLoading />
        ) : loadFailed && !chats.length ? (
          // design chat-load-failed
          <EmptyState
            icon={mdiCloudOffOutline}
            title={intl`Messages could not load`}
            help={intl`Check the connection, then try again.`}
            action={{
              label: intl`Try again`,
              onPress: this.retryLoad,
              primary: true,
            }}
          />
        ) : !chats.length ? (
          // design empty pattern (base.css .empty): round icon, title, quiet help
          <EmptyState
            icon={mdiForumOutline}
            title={intl`No messages yet`}
            help={intl`Messages in this group show here.`}
          />
        ) : null}
        {/* no list when empty: it grows too and would push the empty state up */}
        {!!chats.length && (
          <MessageList
            acceptFile={this.acceptFile}
            head={head}
            isGroupChat
            list={chats}
            loadMore={this.loadMore}
            rejectFile={this.rejectFile}
            resolveChat={this.resolveChat}
          />
        )}
      </Layout>
    )
  }
  onSelectionChange = (
    event: NativeSyntheticEvent<TextInputSelectionChangeEventData>,
  ) => {
    const selection = event.nativeEvent.selection
    this.editingTextReplace = false
    if (selection.start !== selection.end) {
      this.edittingTextEmoji = this.state.editingText.substring(
        selection.start,
        selection.end,
      )
      this.editingTextReplace = true
    } else {
      this.edittingTextEmoji = this.state.editingText.substring(
        0,
        selection.start,
      )
    }
  }
  closeEmoji = () => this.setState({ emojiTurnOn: false })
  setEmojiSearching = (emojiSearching: boolean) =>
    this.setState({ emojiSearching })
  emojiSelectFunc = (emoji: string) => {
    const newText = this.edittingTextEmoji.concat(emoji)
    if (this.state.editingText === '') {
      this.setState({ editingText: emoji })
      this.edittingTextEmoji = emoji
    } else {
      if (!this.editingTextReplace) {
        this.setState({
          editingText: this.state.editingText.replace(
            this.edittingTextEmoji,
            newText,
          ),
        })
        this.edittingTextEmoji = this.edittingTextEmoji.concat(emoji)
      } else {
        this.setState({
          editingText: this.state.editingText.replace(
            this.edittingTextEmoji,
            emoji,
          ),
        })
        this.editingTextReplace = false
        this.edittingTextEmoji = emoji
      }
    }
  }
  view?: ScrollView
  setViewRef = (ref: ScrollView) => {
    this.view = ref
  }

  private justMounted = true
  private closeToBottom = true
  private currentScrollPosition = 0
  private isLoadingMore = false
  onContentSizeChange = (newWidth?: number, newHeight?: number) => {
    if (this.closeToBottom) {
      this.view?.scrollToEnd({
        animated: !this.justMounted,
      })
      if (this.justMounted) {
        this.justMounted = false
      }
    }
    // scroll to last position after load more
    if (newHeight && this.isLoadingMore) {
      this.isLoadingMore = false
      this.view?.scrollTo({
        y: newHeight - this.currentScrollPosition,
        animated: false,
      })
    }
  }
  onScroll = (ev: NativeSyntheticEvent<NativeScrollEvent>) => {
    const layoutSize = ev.nativeEvent.layoutMeasurement
    const layoutHeight = layoutSize.height
    const contentOffset = ev.nativeEvent.contentOffset
    const contentSize = ev.nativeEvent.contentSize
    const contentHeight = contentSize.height
    const paddingToBottom = 20
    this.closeToBottom =
      layoutHeight + contentOffset.y >= contentHeight - paddingToBottom
    this.currentScrollPosition = contentHeight
  }

  me = ctx.uc.me()
  resolveBuddy = (creator: string) => {
    if (creator === this.me.id) {
      return this.me
    }
    if (creator.startsWith('#')) {
      // check message come from guest
      // board chat-webchat-thread: the visitor's name, as on the Webchat tab
      const wc = ctx.chat.getGroupById(this.props.groupId)?.webchat
      return {
        id: creator.replace('#', ''),
        name: wc?.webchatinfo?.profinfo_formatted || intl`Guest`,
        avatar: null,
      }
    }
    return ctx.contact.getUcUserById(creator) || {}
  }
  resolveChat = (id: string) => {
    const chat = this.chatById[id] as ChatMessage
    const text = chat.text
    const file = ctx.chat.getFileById(chat.file)
    const creator = this.resolveBuddy(chat.creator)
    return {
      id,
      creatorId: creator.id,
      creatorName:
        (chat.creator !== this.me.id &&
          getPbxName({ partyNumber: chat.creator })) ||
        creator.name ||
        creator.id,
      creatorAvatar: creator.avatar,
      file,
      text,
      type: chat.type,
      created: chat.created,
      createdByMe: creator.id === this.me.id,
    }
  }

  loadMore = () => {
    this.isLoadingMore = true
    this.setState({ loadingMore: true, loadMoreFailed: false })
    this.numberOfChatsPerLoadMore =
      this.numberOfChatsPerLoadMore + numberOfChatsPerLoad
    const oldestChat =
      ctx.chat.getMessagesByThreadId(this.props.groupId)[0] ||
      ({} as ChatMessage)
    const oldestCreated = oldestChat.created || 0
    const max = this.numberOfChatsPerLoadMore
    const end = oldestCreated
    const query = {
      max,
      end,
    }
    ctx.uc
      .getGroupChats(this.props.groupId, query)
      .then(chats => {
        ctx.chat.pushMessages(this.props.groupId, chats)
      })
      .catch((err: Error) => {
        console.log('earlier chats not loaded:', err?.message)
        this.isLoadingMore = false
        // nothing came: without this the check below marks the thread fully loaded
        this.numberOfChatsPerLoadMore -= numberOfChatsPerLoad
        this.setState({ loadMoreFailed: true })
      })
      .then(() => {
        this.setState({ loadingMore: false })
      })
      .then(() => {
        const id = this.props.groupId
        const totalChatLoaded = ctx.chat.getMessagesByThreadId(id).length
        if (totalChatLoaded < this.numberOfChatsPerLoadMore) {
          ctx.chat.updateThreadConfig(id, true, {
            allMessagesLoaded: true,
          })
        }
      })
  }

  setEditingText = (editingText: string) => {
    this.setState({
      editingText,
    })
  }

  submitting = false
  submitEditingText = () => {
    if (this.submitting) {
      return
    }
    const txt = this.state.editingText.trim()
    if (!txt) {
      return
    }
    if (this.state.emojiTurnOn) {
      this.setState({ emojiTurnOn: !this.state.emojiTurnOn })
    }
    this.submitting = true
    ctx.uc
      .sendGroupChatText(this.props.groupId, txt)
      .then(chat => {
        ctx.chat.pushMessages(this.props.groupId, [chat as ChatMessage])
        this.setState({ editingText: '' })
      })
      .catch((err: Error) => {
        // design chat-send-failed: the text stays in the box, a short toast says why
        // no technical detail line: the board shows the words only
        console.log('chat send failed:', err?.message)
        ctx.toast.error(
          {
            message: intlDebug`Not sent. Check the connection and tap Send again.`,
          },
          5000,
          true,
        )
      })
      .then(() => {
        this.submitting = false
      })
  }
  updateConfStatus = (conf_id: string, isClose: boolean) => {
    const g = ctx.chat.getGroupById(conf_id)
    const newItem = {
      ...g,
      webchat: {
        ...g.webchat,
        conf_status: isClose
          ? Constants.CONF_STATUS_INACTIVE
          : Constants.CONF_STATUS_INVITED,
      },
    } as ChatGroup
    ctx.chat.upsertGroup(newItem)
  }
  // design chat-group-leave: ask first, you cannot come back on your own
  confirmLeave = () => {
    // design chat-webchat-leave: a web chat asks too; the visitor may lose the chat
    const g = ctx.chat.getGroupById(this.props.groupId)
    if (ctx.chat.isWebchat(this.props.groupId)) {
      const who = webchatThread(g?.webchat as WebchatConf, g?.name).name
      RnAlert.prompt({
        title: intl`Leave the chat with ${who}?`,
        message: intl`If no colleague is in it, the chat ends for the visitor.`,
        confirmText: intl`Leave chat`,
        dismissText: intl`Cancel`,
        danger: true,
        onConfirm: this.leave,
      })
      return
    }
    const name = ctx.chat.getGroupById(this.props.groupId)?.name || ''
    RnAlert.prompt({
      title: intl`Leave ${name}?`,
      message: intl`You stop getting its messages. To come back, someone in the group must invite you.`,
      confirmText: intl`Leave group`,
      dismissText: intl`Cancel`,
      danger: true,
      onConfirm: this.leave,
    })
  }
  leave = () => {
    const conf_id = this.props.groupId
    const isWebchat = ctx.chat.isWebchat(conf_id)
    ctx.uc
      .leaveChatConference(conf_id, leaveRejoinable(isWebchat))
      .then(res => {
        if (isWebchat) {
          // leave webchat then close conference
          // update conf_status
          this.updateConfStatus(conf_id, res.closes)
        } else {
          ctx.chat.removeGroup(conf_id)
        }
        ctx.nav.backToPageChatRecents()
      })
      .catch((err: Error) => {
        ctx.chat.actionFailed(intlDebug`Couldn’t leave the group`, err)
      })
  }

  invite = () => {
    ctx.nav.goToPageChatGroupInvite({ groupId: this.props.groupId })
  }
  call = (target: string, bVideoEnabled: boolean) => {
    if (bVideoEnabled) {
      ctx.call.startVideoCall(target)
    } else {
      ctx.call.startCall(target)
    }
  }
  callVoiceConference = () => {
    let target = this.props.groupId
    if (!target.startsWith('uc')) {
      target = 'uc' + this.props.groupId
    }
    this.call(target, false)
  }
  callVideoConference = () => {
    let target = this.props.groupId
    if (!target.startsWith('uc')) {
      target = 'uc' + this.props.groupId
    }
    this.call(target, true)
  }

  readFile = (file: { type: string; name: string; uri: string }) => {
    const fileType = formatFileType(file.name)
    this.setState({ blobFile: { url: file.uri, fileType } })
  }

  sendFile = (file: { type: string; name: string; uri: string }) => {
    // with the UC link down the ucclient call never answers (iPhone 12-20: no
    // toast after 40 s): fail at once (board chat-file-send-failed)
    if (ctx.auth.ucState !== 'success') {
      ctx.chat.fileSendFailed(
        file.name,
        new Error(`UC not ready: ${ctx.auth.ucState}`),
      )
      return
    }
    this.readFile(file)
    const groupId = this.props.groupId
    ctx.uc
      .sendFiles(groupId, file as any as Blob)
      .then(res => this.onSendFileSuccess(res, file as any as Blob))
      .catch((err: Error) => ctx.chat.fileSendFailed(file.name, err))
  }
  handleSaveBlobFileWeb = async (
    data: Blob,
    file: ChatFile,
    chat: ChatMessage,
  ) => {
    const { groupId } = this.props
    try {
      const url = await saveBlobFile(
        file.id,
        file.topic_id,
        file.fileType,
        data,
      )
      Object.assign(file, { url })
      ctx.chat.upsertFile(file)
      ctx.chat.pushMessages(groupId, chat)
    } catch (err) {
      console.error('PageChatGroupDetail.handleSaveBlobFileWeb err', err)
    }
  }
  onSendFileSuccess = (
    res: { file: ChatFile; chat: ChatMessage },
    file: Blob,
  ) => {
    const groupId = this.props.groupId
    const { blobFile } = this.state
    this.setState({ topic_id: res.file.topic_id })
    Object.assign(res.file, blobFile, { save: 'success' })
    if (isWeb) {
      this.handleSaveBlobFileWeb(file, res.file as ChatFile, res.chat)
    } else {
      const kept = res.file as ChatFile
      keepSentChatFile(kept.id, kept.fileType, kept.url || '')
      ctx.chat.upsertFile(res.file)
      ctx.chat.pushMessages(groupId, res.chat)
    }
  }
  acceptFile = (file: { id: string; name: string }) => {
    ctx.uc
      .acceptFile(file.id)
      .then(blob => this.onAcceptFileSuccess(blob as Blob, file))
      .catch(this.onAcceptFileFailure)
  }

  onAcceptFileSuccess = (
    blob: Blob,
    file: {
      id: string
      name: string
    },
  ) => {
    const type = ['PNG', 'JPG', 'JPEG', 'GIF']
    const fileType = type.includes(
      file.name.split('.').pop()?.toUpperCase() || '',
    )
      ? 'image'
      : 'other'
    const reader = new FileReader()
    reader.onload = async event => {
      const url = event.target?.result
      const f = ctx.chat.getFileById(file.id)
      if (!f) {
        return
      }
      Object.assign(f, {
        url,
        fileType,
      })
    }

    reader.readAsDataURL(blob)

    saveBlob(blob, file.name)
  }

  onAcceptFileFailure = (err: Error) => {
    ctx.chat.actionFailed(intlDebug`Couldn’t accept the file`, err)
  }
  rejectFile = (file: { id: string }) => {
    ctx.uc.rejectFile(file).catch(this.onRejectFileFailure)
  }
  onRejectFileFailure = (err: Error) => {
    ctx.chat.actionFailed(intlDebug`Couldn’t decline the file`, err)
  }
}
