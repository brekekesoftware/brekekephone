import { reaction } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  TextInputSelectionChangeEventData,
} from 'react-native'
import { AppState, View } from 'react-native'

import { mdiCloudOffOutline, mdiPhone, mdiVideo } from '#/assets/icons'
import {
  emojiHeight,
  mdiForumOutline,
  numberOfChatsPerLoad,
} from '#/components/chatConfig'
import {
  ChatLoadEarlier,
  ChatLoadFailed,
  ChatLoading,
  ChatNewPill,
  MessageList,
  pillHeight,
} from '#/components/ChatMessageList'
import { EmojiPanel, homeInset } from '#/components/EmojiPanel'
import { EmptyState } from '#/components/EmptyState'
import {
  ChatInput,
  composeSize,
  hintsHeight,
} from '#/components/FooterChatInput'
import { Layout } from '#/components/Layout'
import { defaultTimeout, isWeb } from '#/config'
import type { ChatFile, ChatMessage } from '#/stores/chatStore'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnStacker } from '#/stores/RnStacker'
import { arrToMap } from '#/utils/arrToMap'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { formatFileType } from '#/utils/formatFileType'
import { isLarge } from '#/utils/largeFont'
import { pickFile } from '#/utils/pickFile'
import { keepSentChatFile, saveBlob } from '#/utils/saveBlob'
import { saveBlobFile } from '#/utils/saveBlob.web'

@observer
export class PageChatDetail extends Component<{
  buddy: string
}> {
  get chatById() {
    return arrToMap(
      ctx.chat.getMessagesByThreadId(this.props.buddy),
      'id',
      (m: ChatMessage) => m,
    ) as { [k: string]: ChatMessage }
  }

  state = {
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
    blobVideo: undefined,
    newCount: 0,
  }

  numberOfChatsPerLoadMore = numberOfChatsPerLoad
  edittingTextEmoji = ''
  editingTextReplace = false

  private disposeBox?: () => void
  stopReload?: () => void
  stopContactReload?: () => void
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
    // a contact lookup with no PBX finds nothing: ask again when it is back
    this.stopContactReload = reaction(
      () => ctx.auth.pbxState,
      s => s === 'success' && ctx.contact.updateContact(this.props.buddy),
    )
    this.componentDidMountAsync()
    // back to this chat: the app comes to the front, or the page over it closes
    this.appState = AppState.addEventListener('change', () =>
      this.readOnServer(),
    )
    this.disposeTop = reaction(
      () => RnStacker.stacks.length,
      () => this.readOnServer(),
    )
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
  disposeTop?: () => void
  appState?: { remove: () => void }
  retryLoad = () => {
    this.componentDidMountAsync()
  }
  reloadRecent = () => {
    const { buddy: id } = this.props
    ctx.uc
      .getBuddyChats(id, { max: numberOfChatsPerLoad })
      .then(chats => {
        const { isUnread } = ctx.chat.getThreadConfig(id)
        // only what is new, or the old messages ring and notify again
        const known = new Set(ctx.chat.getMessagesByThreadId(id).map(m => m.id))
        ctx.chat.pushMessages(
          id,
          chats.filter(m => !known.has(m.id)),
          isUnread,
        )
      })
      .catch((err: Error) =>
        console.log('reloadRecent: failed to get recent chats', err),
      )
  }
  componentDidMountAsync = async () => {
    const { buddy: id } = this.props
    // read on open: the waits below can take 20 s, and the chat notice must go now
    ctx.chat.updateThreadConfig(id, false, {
      isUnread: false,
    })
    ctx.contact.updateContact(id)
    this.setState({ loadingRecent: true, loadFailed: false })
    // UC signs in only after the PBX: when the PBX does not answer, do not wait 10 s more for UC
    if (await ctx.auth.waitPbx()) {
      await ctx.auth.waitUc()
    }
    await ctx.uc
      .getBuddyChats(id, { max: numberOfChatsPerLoad })
      .then(chats => {
        ctx.chat.pushMessages(id, chats)
        BackgroundTimer.setTimeout(this.onContentSizeChange, defaultTimeout)
      })
      .catch((err: Error) => {
        // design chat-load-failed: say so on the page, no error sheet; when UC was not
        // signed in yet (PBX down, or a multi-account switch BUG-1256) it loads by itself once UC is in
        console.log('chat history not loaded:', err?.message)
        this.setState({ loadFailed: true })
      })
    this.setState({ loadingRecent: false })
    ctx.uc.readUnreadChats(id)
    ctx.chat.updateThreadConfig(id, false, {
      isUnread: false,
    })
  }
  // messages of this open chat that the chat server still counts as unread: without
  // the read the next sign-in sends them again as new, with a notice
  unreadOnServer = false
  readOnServer = async () => {
    const { buddy: id } = this.props
    const top = RnStacker.stacks[RnStacker.stacks.length - 1] as any as
      { name: string; buddy: string } | undefined
    // not while the app is in the background or another page covers this chat
    if (
      !this.unreadOnServer ||
      AppState.currentState !== 'active' ||
      top?.name !== 'PageChatDetail' ||
      top.buddy !== id
    ) {
      return
    }
    this.unreadOnServer = false
    try {
      await ctx.uc.readUnreadChats(id)
    } catch (err) {
      this.unreadOnServer = true
      console.log('chat not marked read:', (err as Error)?.message)
    }
  }
  componentDidUpdate = () => {
    const { buddy: id } = this.props
    if (ctx.chat.getThreadConfig(id).isUnread) {
      this.unreadOnServer = true
      this.readOnServer()
      ctx.chat.updateThreadConfig(id, false, {
        isUnread: false,
      })
      // the list does not follow new messages while the emoji panel is open
      if (this.state.emojiTurnOn) {
        this.setState({ newCount: this.state.newCount + 1 })
      }
    }
    this.makeHints()
  }
  // a new message from them: the model writes 3 reply hints over the text box
  makeHints = () => {
    const { buddy: id } = this.props
    if (this.state.editingText || !ctx.ai.canRun()) {
      return
    }
    const list = ctx.chat.getMessagesByThreadId(id)
    ctx.ai.makeHints(
      id,
      list
        // past files are UC JSON text with no m.file: hintPrompt drops them
        .filter(m => !!m.text && !m.file)
        .map(m => ({
          id: m.id,
          me: m.creator === this.me.id,
          text: m.text as string,
        })),
    )
  }
  componentWillUnmount = () => {
    this.disposeBox?.()
    this.disposeTop?.()
    this.appState?.remove()
    this.stopReload?.()
    this.stopContactReload?.()
    if (isWeb) {
      const { topic_id } = this.state
      if (topic_id) {
        caches.delete(topic_id)
      }
    }
  }
  onNewPillPress = () => {
    this.setState({ newCount: 0 })
    this.view?.scrollToEnd()
  }
  renderChatInput = () => (
    <View
      onLayout={
        isLarge()
          ? e => this.setState({ footerHeight: e.nativeEvent.layout.height })
          : undefined
      }
    >
      {this.state.emojiTurnOn && !!this.state.newCount && (
        <ChatNewPill
          count={this.state.newCount}
          onPress={this.onNewPillPress}
        />
      )}
      <ChatInput
        emojiOn={this.state.emojiTurnOn}
        onEmojiTurnOn={() =>
          this.setState(
            { emojiTurnOn: !this.state.emojiTurnOn, newCount: 0 },
            () => {
              this.view?.scrollToEnd()
            },
          )
        }
        onSelectionChange={this.onSelectionChange}
        onTextChange={this.setEditingText}
        onTextSubmit={this.submitEditingText}
        openFileRnPicker={() => pickFile(this.sendFile)}
        text={this.state.editingText}
        hints={ctx.ai.hints[this.props.buddy]}
        onHint={this.setEditingText}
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
    const { buddy: id } = this.props
    const { allMessagesLoaded } = ctx.chat.getThreadConfig(id)
    const {
      loadingMore,
      loadMoreFailed,
      loadingRecent,
      loadFailed,
      emojiTurnOn,
      newCount,
    } = this.state
    const listMessage = ctx.chat.getMessagesByThreadId(this.props.buddy)
    // offline the PBX/UC user lists are empty: use the name the Chat list saved (iPhone
    //   showed '1105' under a list row 'Hanako Sato'), then the id
    const name =
      getPbxName({ partyNumber: id }) ||
      ctx.contact.getUcUserById(id)?.name ||
      ctx.auth.getCurrentData()?.recentChats.find(c => c.id === id)?.name ||
      // Android cold start offline: the signed-in account is not set yet, so look in all
      ctx.account.accountData
        .map(d => d.recentChats?.find(c => c.id === id)?.name)
        .find(Boolean) ||
      id
    const hints = ctx.ai.hints[id]

    // right above the first message (board .bubs, pinned to the bottom)
    const head = loadFailed ? (
      // design chat-load-failed-some
      <ChatLoadFailed onRetry={this.retryLoad} newest />
    ) : loadMoreFailed ? (
      // design chat-load-failed-some
      <ChatLoadFailed onRetry={this.loadMore} />
    ) : allMessagesLoaded ||
      listMessage.length < numberOfChatsPerLoad ? null : (
      <ChatLoadEarlier loading={loadingMore} onPress={this.loadMore} />
    )

    return (
      <Layout
        containerOnContentSizeChange={this.onContentSizeChange}
        containerOnScroll={this.onScroll}
        containerRef={this.setViewRef}
        fabRender={this.renderChatInput}
        noEndSpace
        fabHeight={
          (isLarge() && this.state.footerHeight) ||
          composeSize.height +
            (hints ? hintsHeight : 0) +
            (emojiTurnOn
              ? emojiHeight(this.state.emojiSearching, homeInset) +
                (newCount ? pillHeight : 0)
              : 0)
        }
        onBack={ctx.nav.backToPageChatRecents}
        noTitle
        noTopRule
        peer={{ name, avatar: ctx.contact.getUcUserById(id)?.avatar }}
        title={name}
        // design chat-call: call and video call are icons in the back row (no ⋮ menu)
        navIcons={[
          {
            path: mdiPhone,
            label: intl`Start voice call`,
            onPress: () => ctx.call.startCall(id),
          },
          {
            path: mdiVideo,
            label: intl`Start video call`,
            onPress: () => ctx.call.startVideoCall(id),
          },
        ]}
      >
        {loadingRecent ? (
          <ChatLoading />
        ) : loadFailed && !listMessage.length ? (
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
        ) : !listMessage.length ? (
          // design empty pattern (base.css .empty): round icon, title, quiet help
          <EmptyState
            icon={mdiForumOutline}
            title={intl`No messages yet`}
            help={intl`Messages with ${name} show here.`}
          />
        ) : null}
        {/* no list when empty: it grows too and would push the empty state up */}
        {!!listMessage.length && (
          <MessageList
            acceptFile={this.acceptFile}
            head={head}
            list={listMessage}
            loadMore={this.loadMore}
            peerName={name}
            rejectFile={this.rejectFile}
            resolveChat={this.resolveChat}
          />
        )}
        {/* <video src={this.state.blobVideo}id='video' controls width='320' height='240'/> */}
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
    if (!this.view || this.state.emojiTurnOn) {
      return
    }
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

  resolveChat = (id: string) => {
    const chat = this.chatById[id] as ChatMessage
    const file = ctx.chat.getFileById(chat.file)
    const text = chat.text
    const creator = this.resolveCreator(chat.creator)
    return {
      id,
      creatorId: creator.id,
      creatorName:
        (chat.creator !== this.me.id &&
          getPbxName({ partyNumber: chat.creator })) ||
        creator.name ||
        creator.id,
      creatorAvatar: creator.avatar,
      text,
      type: chat.type,
      file,
      created: chat.created,
      createdByMe: creator.id === this.me.id,
    }
  }
  me = ctx.uc.me()
  resolveCreator = (creator: string) => {
    if (creator === this.me.id) {
      return this.me
    }
    return ctx.contact.getUcUserById(creator) || {}
  }

  loadMore = () => {
    this.isLoadingMore = true
    this.setState({ loadingMore: true, loadMoreFailed: false })
    this.numberOfChatsPerLoadMore =
      this.numberOfChatsPerLoadMore + numberOfChatsPerLoad
    const oldestChat =
      ctx.chat.getMessagesByThreadId(this.props.buddy)[0] || ({} as ChatMessage)
    const oldestCreated = oldestChat.created || 0
    const max = this.numberOfChatsPerLoadMore
    const end = oldestCreated
    const query = { max, end }
    const { buddy: id } = this.props
    ctx.uc
      .getBuddyChats(id, query)
      .then(chats => {
        ctx.chat.pushMessages(id, chats)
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
        const { buddy } = this.props
        const totalChatLoaded = ctx.chat.getMessagesByThreadId(buddy).length
        if (totalChatLoaded < this.numberOfChatsPerLoadMore) {
          ctx.chat.updateThreadConfig(buddy, false, {
            allMessagesLoaded: true,
          })
        }
      })
  }

  setEditingText = (editingText: string) => {
    this.setState({ editingText })
    ctx.ai.clearHints(this.props.buddy)
  }
  submitting = false
  submitEditingText = () => {
    const txt = this.state.editingText.trim()
    if (!txt || this.submitting) {
      return
    }
    if (this.state.emojiTurnOn) {
      this.setState({ emojiTurnOn: !this.state.emojiTurnOn })
    }
    this.submitting = true
    //
    ctx.uc
      .sendBuddyChatText(this.props.buddy, txt)
      .then(this.onSubmitEditingTextSuccess)
      .catch(this.onSubmitEditingTextFailure)
      .then(() => {
        this.submitting = false
      })
  }
  onSubmitEditingTextSuccess = (chat: unknown) => {
    ctx.chat.pushMessages(this.props.buddy, chat as ChatMessage)
    this.setState({ editingText: '' })
  }
  onSubmitEditingTextFailure = (err: Error) => {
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
  }
  acceptFile = (file: { id: string; name: string; fileType: string }) => {
    ctx.uc
      .acceptFile(file.id)
      .then(blob => this.onAcceptFileSuccess(blob as Blob, file))
      .catch(this.onAcceptFileFailure)
  }

  onAcceptFileSuccess = (blob: Blob, file: { id: string; name: string }) => {
    const fileType = formatFileType(file.name)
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
  rejectFile = (file: object) => {
    ctx.uc.rejectFile(file).catch(this.onRejectFileFailure)
  }
  onRejectFileFailure = (err: Error) => {
    ctx.chat.actionFailed(intlDebug`Couldn’t decline the file`, err)
  }

  readFile = (file: { type: string; name: string; uri: string }) => {
    const fileType = formatFileType(file.name)
    this.setState({ blobFile: { url: file.uri, fileType } })
  }
  handleSaveBlobFileWeb = async (
    data: Blob,
    file: ChatFile,
    chat: ChatMessage,
  ) => {
    const buddyId = this.props.buddy
    try {
      const url = await saveBlobFile(
        file.id,
        file.topic_id,
        file.fileType,
        data,
      )
      Object.assign(file, { url })
      ctx.chat.upsertFile(file)
      ctx.chat.pushMessages(buddyId, chat)
    } catch (err) {
      console.error('PageChatDetail.handleSaveBlobFileWeb err', err)
    }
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
    // the thread id is the UC user id (texts go to user_id: buddy), so a UC user list
    // that is not loaded yet must not send the file to an empty user_id (A50 (1))
    const u = ctx.contact.getUcUserById(this.props.buddy)
    const targetId = u?.id || this.props.buddy
    if (!targetId) {
      ctx.chat.fileSendFailed(file.name, new Error('No chat target'))
      return
    }
    ctx.uc
      .sendFile(targetId, file as any as Blob)
      .then(res => {
        this.setState({ topic_id: res.file.topic_id })
        const buddyId = this.props.buddy
        Object.assign(res.file, this.state.blobFile, { save: 'success' })
        Object.assign(res.file, { target: { user_id: buddyId } })
        if (isWeb) {
          this.handleSaveBlobFileWeb(
            file as any as Blob,
            res.file as ChatFile,
            res.chat,
          )
        } else {
          const kept = res.file as ChatFile
          keepSentChatFile(kept.id, kept.fileType, kept.url || '')
          ctx.chat.upsertFile(res.file)
          ctx.chat.pushMessages(buddyId, res.chat)
        }
      })
      .catch((err: Error) => ctx.chat.fileSendFailed(file.name, err))
  }
}
