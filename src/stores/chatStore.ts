import PushNotificationIOS from '@react-native-community/push-notification-ios'
import { decode } from 'html-entities'
import { sortBy, uniqBy } from 'lodash'
import { action, computed, observable } from 'mobx'
import { AppState } from 'react-native'
import { Notifications } from 'react-native-notifications'

import type { Conference } from '#/brekekejs'
import { Constants } from '#/brekekejs/ucclient'
import { isAndroid, isIos, isWeb } from '#/config'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnStacker } from '#/stores/RnStacker'
import { arrToMap } from '#/utils/arrToMap'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { addChatNoticeId, takeChatNoticeIds } from '#/utils/chatNoticeIds'
import { filterTextOnly } from '#/utils/formatChatContent'
import { rnVibrate } from '#/utils/rnVibrate'
import { saveBlobFile } from '#/utils/saveBlob'
import { waitTimeout } from '#/utils/waitTimeout'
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

  handleMoveToChatGroupDetail = async (groupId: string) => {
    const ca = ctx.auth.getCurrentAccount()
    if (!ca?.ucEnabled) {
      // this should not happen
      const msg = !ca ? 'not signed in' : 'UC is disabled'
      throw new Error(`Failed to handle UC group chat: ${msg}`)
    }
    const signingIn = ctx.auth.ucState !== 'success'
    if (signingIn) {
      const connecting = {
        title: '...',
        message: intl`Connecting to ${'UC'}...`,
        confirmText: 'OK',
        dismissText: false,
      } as const
      RnAlert.prompt(connecting)
      await ctx.auth.waitUc()
      // not dismiss(): OK may be pressed, and another question may be in front
      RnAlert.remove(connecting)
    }
    let i: Conference = ctx.uc.getChatGroupInfo(groupId)
    // the server sends the groups a second or more after the sign-in
    for (
      let n = 0;
      signingIn && n < 10 && i.conf_status === Constants.CONF_STATUS_INACTIVE;
      n++
    ) {
      await waitTimeout(500)
      i = ctx.uc.getChatGroupInfo(groupId)
    }
    const status = i.conf_status
    const name = i.subject || groupId
    if (status === Constants.CONF_STATUS_INACTIVE) {
      RnAlert.prompt({
        title: name,
        message: intl`You have rejected this group or it has been deleted`,
        confirmText: 'OK',
        dismissText: false,
      })
      const d = await ctx.auth.getCurrentDataAsync()
      if (d) {
        d.recentChats = d.recentChats.filter(c => c.id !== groupId)
        ctx.account.saveAccountsToLocalStorageDebounced()
      }
    } else if (status === Constants.CONF_STATUS_INVITED) {
      RnAlert.prompt({
        title: name,
        message: intl`Do you want to join this group?`,
        confirmText: intl`Join`,
        onConfirm: async () => {
          await ctx.uc.joinChatGroup(groupId)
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
    // the chat list also reads the saved recent chats: drop the group there too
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
    this.messagesByThreadId = {}
    this.threadConfig = {}
    this.groups = []
    this.filesMap = {}
    this.timeoutTransferImage = {}
  }
}

ctx.chat = new ChatStore()
