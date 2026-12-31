import PushNotificationIOS from '@react-native-community/push-notification-ios'
import { decode } from 'html-entities'
import { sortBy, uniqBy } from 'lodash'
import { action, computed, observable, runInAction } from 'mobx'
import { AppState } from 'react-native'
import { Notifications } from 'react-native-notifications'

import type { Conference } from '#/brekekejs'
import { Constants } from '#/brekekejs/ucclient'
import { isAndroid, isIos, isWeb } from '#/config'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import type { IntlDebug } from '#/stores/intl'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnStacker } from '#/stores/RnStacker'
import { arrToMap } from '#/utils/arrToMap'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { addChatNoticeId, takeChatNoticeIds } from '#/utils/chatNoticeIds'
import { lastPreviewMessage, previewKind } from '#/utils/chatPreview'
import { isPbxDown } from '#/utils/colleaguesView'
import { filterTextOnly, formatChatContent } from '#/utils/formatChatContent'
import { rnVibrate } from '#/utils/rnVibrate'
import { saveBlobFile } from '#/utils/saveBlob'
import { shortFileName } from '#/utils/shortFileName'
import { webPlayDing } from '#/utils/webPlayDing'
import { webShowNotification } from '#/utils/webShowNotification'

export type ChatMessage = {
  id: string
  text?: string
  file?: string
  type: number
  creator: string
  created: number
  conf_id?: string
}
export type ChatFile = {
  id: string
  name: string
  incoming: boolean
  size: number
  state: string // 'waiting' | 'started' | 'success' | 'stopped' | 'failure'
  transferPercent: number
  fileType: string
  url?: string
  target?: ChatTarget
  topic_id: string
  save?: 'started' | 'success' | 'failure'
}
export type ChatTarget = {
  tenant: string
  user_id: string
}
export type ChatMessageConfig = {
  id: string
  isUnread: boolean
  isGroup: boolean
  allMessagesLoaded?: boolean
}
export type ChatGroup = {
  id: string
  name: string
  inviter: string
  jointed: boolean
  members: string[]
  webchat?: Conference // check group is webchat
}
export const FileEvent = {
  onFileReceived: 'onFileReceived',
  onFileProgress: 'onFileProgress',
  onFileFinished: 'onFileFinished',
}
export const TIMEOUT_TRANSFER_IMAGE = 60000
export const TIMEOUT_TRANSFER_VIDEO = 180000

export class ChatStore {
  constructor() {
    // a chat page also marks itself read behind the background: its notice goes
    // when the user is back and sees that chat
    AppState.addEventListener('change', s => {
      if (s !== 'active') {
        return
      }
      const top = RnStacker.stacks[RnStacker.stacks.length - 1] as any as
        { name?: string; buddy?: string; groupId?: string } | undefined
      const id =
        top?.name === 'PageChatDetail'
          ? top.buddy
          : top?.name === 'PageChatGroupDetail'
            ? top.groupId
            : undefined
      if (id) {
        this.cancelChatNotices(id)
      }
    })
  }
  private cancelChatNotices = (threadId: string) => {
    if (isAndroid) {
      takeChatNoticeIds(threadId).forEach(n =>
        Notifications.cancelLocalNotification(n),
      )
    }
  }

  timeoutTransferImage: { [k: string]: number } = {}

  @observable accessor messagesByThreadId: { [k: string]: ChatMessage[] } = {}
  getMessagesByThreadId = (id: string) => this.messagesByThreadId[id] || []

  @observable accessor threadConfig: { [k: string]: ChatMessageConfig } = {}

  @computed get unreadCount() {
    const idMap: { [k: string]: boolean } = {}
    const l1 = filterTextOnly(
      Object.values(this.threadConfig).filter(v => {
        idMap[v.id] = true
        return v.isUnread && this.getMessagesByThreadId(v.id).length
      }) as any,
    ).length
    const ca = ctx.auth.getCurrentAccount()
    const d = ctx.auth.getCurrentData()
    if (!d && ca) {
      ctx.account.findDataWithDefault(ca)
    }
    const l2 = filterTextOnly(
      d?.recentChats.filter(c => !idMap[c.id] && c.unread),
    ).length
    return l1 + l2
  }
  getNumberWebchatNoti = () =>
    this.groups.filter(
      s =>
        s.webchat &&
        s.webchat.conf_status === Constants.CONF_STATUS_INVITED_WEBCHAT,
    )?.length

  // threadId can be uc user id or group id
  // TODO: threadId can be duplicated between them
  @computed get threadIdsOrderedByRecent() {
    return sortBy(
      Object.keys(this.messagesByThreadId),
      k => this.getMessagesByThreadId(k)[0]?.created || -1,
    )
  }
  getWebChatInactiveIds = () =>
    this.groups
      .filter(
        gr =>
          gr.webchat && gr.webchat.conf_status !== Constants.CONF_STATUS_JOINED,
      )
      .map(item => item.id)
  isWebchatJoined = (conf_id: string) =>
    this.groups
      .filter(
        gr =>
          gr.webchat && gr.webchat.conf_status === Constants.CONF_STATUS_JOINED,
      )
      .some(w => w.id === conf_id)
  isWebchat = (conf_id: string) =>
    this.groups.filter(gr => gr.webchat).some(w => w.id === conf_id)

  // Suppress the duplicate local notification for a chat message the user just
  // opened from a chat notification (remote FCM/LPC or local). When UC reconnects
  // and reloads unread chats, pushMessages() re-creates a local notification for
  // that same message — mark it on tap and skip it once, matching thread + body,
  // with a short TTL and consume-once (BUG-1238).
  private suppressedLocalNotifications: {
    threadId: string
    body: string
    at: number
  }[] = []
  private suppressLocalNotificationTtl = 60000
  private normalizeLocalNotificationBody = (body: string) => decode(body).trim()
  private pruneSuppressedLocalNotifications = (now: number) => {
    this.suppressedLocalNotifications =
      this.suppressedLocalNotifications.filter(
        m => now - m.at < this.suppressLocalNotificationTtl,
      )
  }
  suppressNextLocalNotification = (threadId?: string, body?: string) => {
    if (!threadId || !body) {
      return
    }
    const b = this.normalizeLocalNotificationBody(body)
    if (!b) {
      return
    }
    const now = Date.now()
    this.pruneSuppressedLocalNotifications(now)
    this.suppressedLocalNotifications.push({ threadId, body: b, at: now })
  }
  private consumeSuppressedLocalNotification = (
    threadId: string,
    text: string,
  ) => {
    const now = Date.now()
    this.pruneSuppressedLocalNotifications(now)
    const t = this.normalizeLocalNotificationBody(text)
    const idx = this.suppressedLocalNotifications.findIndex(
      m => m.threadId === threadId && !!t && m.body.endsWith(t),
    )
    if (idx < 0) {
      return false
    }
    this.suppressedLocalNotifications.splice(idx, 1)
    return true
  }

  private lastNoticeAt = 0
  pushChatNotification = (
    title: string,
    body: string,
    threadId?: string,
    isGroupChat?: boolean,
    to?: string,
  ) => {
    if (isWeb) {
      return
    }
    body = decode(body)
    // never the same id twice: a second notice with it would replace the first
    this.lastNoticeAt = Math.max(Date.now(), this.lastNoticeAt + 1)
    const id = `message-${this.lastNoticeAt}`
    if (isAndroid) {
      const nativeId = this.lastNoticeAt % 2147483647
      Notifications.postLocalNotification(
        {
          payload: {
            id,
            native_id: nativeId,
            // a tap refused during a call of another account must leave it for a tap after the call
            auto_cancel: false,
            title,
            body,
            threadId,
            isGroupChat,
            number: 0,
            sound: '',
            priority: 'high',
            show_in_foreground: true,
            local_notification: true,
            wake_screen: false,
            ongoing: false,
            lights: true,
            channel: 'brekeke_chat',
            icon: 'ic_launcher',
            pre_app_state: AppState.currentState,
            my_custom_data: 'local_notification',
            is_local_notification: 'local_notification',
            to,
          },
          identifier: id,
          body,
          title,
          sound: 'ding.mp3',
          badge: 0,
          type: '',
          thread: '',
        },
        nativeId,
      )
      if (threadId) {
        addChatNoticeId(threadId, nativeId)
      }
    } else {
      PushNotificationIOS.getApplicationIconBadgeNumber(badge => {
        badge = Number(badge) || 0
        PushNotificationIOS.addNotificationRequest({
          id,
          title,
          body,
          badge,
          sound: 'ding.mp3',
          userInfo: {
            id,
            aps: {
              title,
              threadId,
              isGroupChat,
              body,
              my_custom_data: 'local_notification',
              pre_app_state: AppState.currentState,
              local_notification: true,
              is_local_notification: 'local_notification',
              to,
            },
          },
        })
      })
    }
  }
  // adds messages loaded from the server for a thread (no unread change, no notification)
  addLoadedMessages = (threadId: string, m: ChatMessage[]) => {
    if (!m.length) {
      return // an empty group would get a thread key and show as a 1:1 chat
    }
    this.messagesByThreadId[threadId] = sortBy(
      uniqBy([...this.getMessagesByThreadId(threadId), ...m], 'id'),
      'created',
    )
  }
  pushMessages = (
    threadId: string,
    m: ChatMessage | ChatMessage[],
    isUnread = false,
  ) => {
    const isGroup = this.groups.some(gr => gr.id === threadId)
    const isWebchatJoined = this.isWebchatJoined(threadId)
    const isWebchat = this.isWebchat(threadId)
    if (!Array.isArray(m)) {
      m = [m]
    }
    const messages = this.getMessagesByThreadId(threadId)
    // loaded again after a re-sign-in: it has had its notice
    const isKnown = m.length === 1 && messages.some(x => x.id === m[0].id)
    messages.push(...m)
    this.messagesByThreadId[threadId] = sortBy(
      uniqBy(messages, 'id'),
      'created',
    )
    const a2 = filterTextOnly(m)
    if (!a2.length || (isWebchat && !isWebchatJoined)) {
      return
    }
    this.updateThreadConfig(threadId, isGroup, {
      isUnread,
    })

    // show chat in-app notification
    let name = ''
    if (isGroup) {
      name = ctx.chat.getGroupById(threadId)?.name
    } else {
      // user not set username
      name = getPbxName({ partyNumber: threadId }) || threadId
    }

    // show desktop notification for Web platform
    if (
      isWeb &&
      !isKnown &&
      this.getThreadConfig(threadId).isUnread &&
      m.length === 1
    ) {
      const messageNotification = m[0].text || ''
      webShowNotification({
        type: 'chat',
        id: m[0].id,
        body: messageNotification,
        tag: name,
        title: name,
      })
    }

    if (m.length === 1 && !isKnown && AppState.currentState !== 'active') {
      const text = m[0]?.text || ''
      if (!this.consumeSuppressedLocalNotification(threadId, text)) {
        this.pushChatNotification(
          name,
          text,
          threadId,
          isGroup,
          ctx.auth.getCurrentAccount()?.pbxUsername ?? '',
        )
      }
    }
    // play chat notification sound & vibration
    const isTalking =
      ctx.call.calls.some(c => c.answered) ||
      Object.values(ctx.call.callkeepActionMap).some(a => a === 'answerCall')
    const s = RnStacker.stacks[RnStacker.stacks.length - 1] as any as {
      groupId?: string
      buddy?: string
      name?: string
    }
    const shouldPlayChatNotificationSoundVibration =
      !isTalking &&
      AppState.currentState === 'active' &&
      (isGroup
        ? !(s?.name === 'PageChatGroupDetail' && s?.groupId === threadId)
        : !(s?.name === 'PageChatDetail' && s?.buddy === threadId))
    if (shouldPlayChatNotificationSoundVibration) {
      this.playChatNotificationSoundVibration()
    }
  }

  // design chat-group-gone: a group chat declined or deleted: one alert with its
  //   name, and the row leaves the chat list
  showGroupGone = async (groupId: string, rowName?: string) => {
    const d = await ctx.auth.getCurrentDataAsync()
    const i = ctx.uc.getChatGroupInfo(groupId) as Conference | undefined
    const name =
      i?.subject ||
      this.getGroupById(groupId)?.name ||
      d?.recentChats.find(c => c.id === groupId)?.name ||
      rowName ||
      groupId
    RnAlert.prompt({
      title: intl`Group chat not available`,
      message: intl`You declined “${name}”, or it was deleted. It is taken off your chat list.`,
      confirmText: 'OK',
      dismissText: false,
    })
    if (d) {
      d.recentChats = d.recentChats.filter(c => c.id !== groupId)
      ctx.account.saveAccountsToLocalStorageDebounced()
    }
  }
  // design chat-action-failed: a chat action that failed (file accept/decline, invite
  //   join/decline, create, invite, leave, unread): 'Couldn’t …' + the next step + OK,
  //   no technical line (the error goes to the log)
  // next: the line under the title when the board has its own (chat-webchat-answer-failed, chat-pick-failed)
  // board chat-file-send-failed: the server refused the file at the start, nothing is in
  // the box or thread: name the file and say to choose it again; a long name (iOS library
  // photo code name) is cut in the middle to 13 letters (as long as the board's
  // Floor_map.pdf) so the next step still fits the 2-line toast (18 cut it)
  fileSendFailed = (name: string, err: unknown) => {
    console.log('chat file send failed:', (err as Error)?.message)
    ctx.toast.error(
      {
        message: intlDebug`Couldn’t send ${shortFileName(name, 13)}. Check the connection, then choose the file again.`,
      },
      5000,
      true,
    )
  }

  actionFailed = (title: IntlDebug, err: unknown, next?: string) => {
    console.error(title.en, err)
    RnAlert.error({
      message: title,
      note: next || intl`Check the connection, then try again.`,
    })
  }

  // ---- group invites: the list, Join / Decline, and the one top notice ----
  @computed get inviteIds(): string[] {
    return this.groups.filter(g => !g.webchat && !g.jointed).map(g => g.id)
  }
  @observable accessor joiningIds: string[] = []
  isJoining = (id: string) => this.joiningIds.includes(id)
  @action private setJoining = (id: string, on: boolean) => {
    this.joiningIds = this.joiningIds.filter(i => i !== id)
    if (on) {
      this.joiningIds = [...this.joiningIds, id]
    }
  }
  joinInvite = async (id: string) => {
    if (this.isJoining(id)) {
      return
    }
    this.setJoining(id, true)
    try {
      await ctx.uc.joinChatGroup(id)
    } catch (err) {
      this.joinFailed(id, err)
    } finally {
      this.setJoining(id, false)
    }
  }
  declineInvite = async (id: string) => {
    if (this.isJoining(id)) {
      return
    }
    try {
      const res = await ctx.uc.leaveChatGroup(id)
      this.removeGroup(res?.id || id)
    } catch (err) {
      ctx.chat.actionFailed(intlDebug`Couldn’t decline the invitation`, err)
    }
  }
  joinFailed = (id: string, err: unknown) => {
    const g = this.getGroupById(id)
    if (!g) {
      // signed out or revoked meanwhile: nothing to say
      return
    }
    const name = g.name || id
    const code = (err as { code?: number } | undefined)?.code
    // 4100 = not signed in; -1 = no answer in 10 s (jsonrpc.js ERROR_TIMEOUT: a dead network
    // with the socket still open), not a deleted group
    const down = code === 4100 || code === -1 || ctx.auth.ucState !== 'success'
    console.error('chat join failed:', code, (err as Error)?.message)
    if (down) {
      this.actionFailed(
        intlDebug`Couldn’t join “${name}”`,
        err,
        intl`Check the connection, then try again.`,
      )
      return
    }
    this.actionFailed(
      intlDebug`Couldn’t join “${name}”`,
      err,
      intl`The group was deleted before you joined. It is taken off your list.`,
    )
    this.removeGroup(id)
  }
  // notice: a new invite lands here; 3 or more within 5 s merge into one
  @observable accessor inviteNotice: { ids: string[]; firstAt: number } = {
    ids: [],
    firstAt: 0,
  }
  private inviteNoticeTimer = 0
  noteInvite = (id: string) => {
    const now = Date.now()
    const n = this.inviteNotice
    const fresh = !n.ids.length || now - n.firstAt > 15000
    this.inviteNotice = {
      ids: fresh ? [id] : [...n.ids.filter(i => i !== id), id],
      firstAt: fresh ? now : n.firstAt,
    }
    BackgroundTimer.clearTimeout(this.inviteNoticeTimer)
    const left = Math.max(1000, 15000 - (now - this.inviteNotice.firstAt))
    this.inviteNoticeTimer = BackgroundTimer.setTimeout(
      this.clearInviteNotice,
      Math.min(5000, left),
    )
  }
  clearInviteNotice = () => {
    BackgroundTimer.clearTimeout(this.inviteNoticeTimer)
    this.inviteNotice = { ids: [], firstAt: 0 }
  }
  // the notice ids that are still invites
  @computed get inviteNoticeIds(): string[] {
    const open = this.inviteIds
    return this.inviteNotice.ids.filter(i => open.includes(i))
  }

  handleMoveToChatGroupDetail = async (groupId: string) => {
    const ca = ctx.auth.getCurrentAccount()
    if (!ca?.ucEnabled) {
      // this should not happen
      const msg = !ca ? 'not signed in' : 'UC is disabled'
      throw new Error(`Failed to handle UC group chat: ${msg}`)
    }
    // board app-info: no UC wait sheet, the connection banner says it; wait
    //   quietly and say so when UC does not come up (board chat-action-failed)
    // a link that already failed (offline) says so at once, not after 10 s of nothing
    //   (iPhone 12-20); UC only starts after the PBX link (ucShouldAuth),
    //   so a PBX link that is down keeps it down too (offline app start)
    const ucDown =
      ctx.auth.ucState === 'failure' ||
      (ctx.auth.ucState !== 'success' &&
        (ctx.auth.ucTotalFailure > 0 ||
          isPbxDown(ctx.auth.pbxState, ctx.auth.pbxTotalFailure)))
    if (ucDown || !(await ctx.auth.waitUc())) {
      this.actionFailed(
        intlDebug`Couldn’t open the group chat`,
        new Error(`UC not ready: ${ctx.auth.ucState}`),
      )
      return
    }
    const i: Conference = ctx.uc.getChatGroupInfo(groupId)
    const status = i.conf_status
    const name = i.subject || groupId
    if (status === Constants.CONF_STATUS_INACTIVE) {
      await this.showGroupGone(groupId)
    } else if (status === Constants.CONF_STATUS_INVITED) {
      // board chat-notice: '{who} invited you to a group chat'
      const inviter = this.getGroupById(groupId)?.inviter
      const who =
        (inviter && ctx.contact.getUcUserById(inviter)?.name) || inviter
      RnAlert.prompt({
        title: name,
        message: who
          ? intl`${who} invited you to a group chat`
          : intl`You are invited to a group chat`,
        confirmText: intl`Join`,
        dismissText: intl`Decline`,
        // onDismiss declines the group: only the Decline button may do that
        dismissOnBackdropPress: false,
        onConfirm: async () => {
          // board chat-notice: a failed Join says so (before: uncaught, nothing shown)
          try {
            await ctx.uc.joinChatGroup(groupId)
          } catch (err) {
            this.joinFailed(groupId, err)
            return
          }
          ctx.nav.customPageIndex = ctx.nav.goToPageChatGroupDetail
          ctx.nav.goToPageChatGroupDetail({ groupId })
        },
        onDismiss: () => {
          ctx.uc.leaveChatGroup(groupId).catch(() => {})
        },
      })
    } else {
      ctx.nav.customPageIndex = ctx.nav.goToPageChatGroupDetail
      ctx.nav.goToPageChatGroupDetail({ groupId })
    }
  }
  @observable accessor chatNotificationSoundRunning: boolean = false
  private playChatNotificationSoundVibration = async () => {
    if (isWeb) {
      webPlayDing()
      return
    }
    if (this.chatNotificationSoundRunning) {
      return
    }
    const playSoundAndVibrate = () => {
      rnVibrate()
      this.chatNotificationSoundRunning = true
      BackgroundTimer.setTimeout(() => {
        this.chatNotificationSoundRunning = false
      }, 700)
    }
    if (isIos) {
      // ios already check by <Video> with ignoreSilentSwitch
      playSoundAndVibrate()
      return
    }
    const rm = await BrekekeUtils.getRingerMode()
    // unknown or RINGER_MODE_SILENT
    if (rm <= 0) {
      return
    }
    // RINGER_MODE_VIBRATE
    if (rm === 1) {
      rnVibrate()
      return
    }
    // RINGER_MODE_NORMAL
    playSoundAndVibrate()
  }

  removeWebchatItem = (conf_id: string) => {
    this.removeGroup(conf_id)
  }

  getThreadConfig = (id: string) =>
    this.threadConfig[id] || ({} as ChatMessageConfig)
  updateThreadConfig = (
    id: string,
    isGroup: boolean,
    c: Partial<ChatMessageConfig>,
  ) => {
    this.threadConfig = {
      ...this.threadConfig,
      [id]: {
        ...this.getThreadConfig(id),
        ...c,
        id,
        isGroup,
      },
    }
    if (c.isUnread === false && AppState.currentState === 'active') {
      this.cancelChatNotices(id)
    }
    if (typeof c.isUnread === 'boolean') {
      this.saveUnreadMark(id, isGroup, c.isUnread)
    }
  }
  // the read mark is saved when it changes: the app can be killed before the Chat list
  // draws, and the chat server sends an unread message only once
  private saveUnreadMark = (id: string, group: boolean, unread: boolean) => {
    const d = ctx.auth.getCurrentData()
    const row = d?.recentChats.find(r => r.id === id)
    if (!d || (row ? row.unread === unread : !unread)) {
      return
    }
    if (row) {
      runInAction(() => {
        row.unread = unread
      })
    } else {
      // a first message while the Chat list never drew: add its row
      const m = lastPreviewMessage(this.getMessagesByThreadId(id))
      if (!m) {
        return
      }
      const kind = previewKind(m)
      const name = group
        ? this.getGroupById(id)?.name
        : getPbxName({ partyNumber: id })
      const text =
        kind === 'photo'
          ? intl`Photo`
          : kind === 'video'
            ? intl`Video`
            : formatChatContent({ ...m, creatorId: m.creator }).text
      runInAction(() => {
        d.recentChats = [
          {
            id,
            name: name || id,
            text,
            type: kind ? 1 : m.type,
            group,
            unread,
            created: m.created as any as string,
          },
          ...d.recentChats,
        ].slice(0, 20)
      })
    }
    ctx.account.saveAccountsToLocalStorageDebounced()
  }

  @observable private accessor filesMap: { [k: string]: ChatFile } = {}

  download = (f: ChatFile) => {
    Object.assign(f, { save: 'started' })
    ctx.chat.upsertFile(f)
    saveBlobFile(f.id, f.topic_id, f.fileType)
      .then(url => {
        this.filesMap[f.id] = Object.assign(this.filesMap[f.id], {
          url,
          save: 'success',
        })
      })
      .catch(() => {
        this.filesMap[f.id] = Object.assign(this.filesMap[f.id], {
          url: '',
          save: 'failure',
        })
      })
  }
  getTransferTimeout = (fileType?: string) =>
    fileType === 'video' ? TIMEOUT_TRANSFER_VIDEO : TIMEOUT_TRANSFER_IMAGE
  startTimeout = (id: string, fileType?: string) => {
    if (!this.timeoutTransferImage[id]) {
      this.timeoutTransferImage[id] = BackgroundTimer.setTimeout(() => {
        this.clearTimeout(id)
        ctx.uc.rejectFile({ id })
      }, this.getTransferTimeout(fileType))
    }
  }
  clearTimeout = (id: string) => {
    if (this.timeoutTransferImage[id]) {
      BackgroundTimer.clearTimeout(this.timeoutTransferImage[id])
      delete this.timeoutTransferImage[id]
    }
  }
  updateTimeout = (id: string) => {
    if (this.timeoutTransferImage[id]) {
      this.clearTimeout(id)
      this.startTimeout(id)
    }
  }

  upsertFile = (
    f: Partial<ChatFile> & Pick<ChatFile, 'id'>,
    fromEvent?: string,
  ) => {
    const f0 = this.filesMap[f.id]
    if (!f0) {
      this.filesMap[f.id] = f as ChatFile
      const fileTypeImageVideo =
        f.fileType === 'image' || f.fileType === 'video'
      if (f.incoming && fileTypeImageVideo) {
        this.download(f as ChatFile)
      }
      this.startTimeout(f.id, f.fileType)
    } else {
      const state =
        f.state === 'stopped' || f.state === 'success' || f.state === 'failure'
      this.filesMap[f.id] = Object.assign(f0, f)
      if (fromEvent && fromEvent === FileEvent.onFileProgress) {
        this.updateTimeout(f.id)
      } else {
        if (state) {
          this.clearTimeout(f.id)
        }
      }
    }
  }
  @action removeFile = (id: string) => {
    delete this.filesMap[id]
  }
  getFileById = (id?: string) => (id ? this.filesMap[id] : undefined)

  @observable accessor groups: ChatGroup[] = []
  upsertGroup = (g: Partial<ChatGroup> & Pick<ChatGroup, 'id'>) => {
    // add default webchatMessages
    const g0 = this.getGroupById(g.id)
    if (g0) {
      Object.assign(g0, g)
    } else {
      this.groups.push(g as ChatGroup)
    }
    this.groups = [...this.groups]
  }
  @action removeGroup = (id: string) => {
    delete this.messagesByThreadId[id]
    delete this.threadConfig[id]
    this.groups = this.groups.filter(gr => gr.id !== id)
    // the saved Chat list row goes too, else a left group stays in the list
    const d = ctx.auth.getCurrentData()
    if (d?.recentChats.some(c => c.id === id)) {
      d.recentChats = d.recentChats.filter(c => c.id !== id)
      ctx.account.saveAccountsToLocalStorageDebounced()
    }
  }
  @computed private get groupsMap() {
    return arrToMap(this.groups, 'id', (g: ChatGroup) => g) as {
      [k: string]: ChatGroup
    }
  }
  getGroupById = (id: string) => this.groupsMap[id]

  clearStore = () => {
    this.clearInviteNotice()
    this.joiningIds = []
    this.messagesByThreadId = {}
    this.threadConfig = {}
    this.groups = []
    this.filesMap = {}
    this.timeoutTransferImage = {}
  }
}

ctx.chat = new ChatStore()
