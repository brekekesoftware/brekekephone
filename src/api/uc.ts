import EventEmitter from 'eventemitter3'
import { encode } from 'html-entities'
import { AppState } from 'react-native'

import type {
  UcBuddy,
  UcBuddyGroup,
  UcChatClient,
  UcConference,
  UcListeners,
  UcMessageLog,
  UcReceieveUnreadText,
  UcResponseLeaveConf,
  UcSearchTexts,
  UcSendFile,
  UcSendFiles,
  UcWebchatConferenceText,
} from '#/brekekejs'
import { ChatClient, Constants, Logger } from '#/brekekejs/ucclient'
import { isWeb } from '#/config'
import { embedApi } from '#/embed/embedApi'
import type { Account } from '#/stores/accountStore'
import type { ChatFile } from '#/stores/chatStore'
import type { UcUser } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { formatFileType } from '#/utils/formatFileType'
import { groupInviteInfo, isInviteReplay } from '#/utils/groupInvite'
import { jsonSafe } from '#/utils/jsonSafe'
import { lateFileRecord } from '#/utils/lateFileRecord'
import { waitTimeout } from '#/utils/waitTimeout'

export const isUcBuddy = (u: object): u is UcBuddy =>
  'user_id' in u && 'group' in u

const codeMapUserStatus = {
  0: 'offline',
  1: 'online',
  2: 'idle',
  3: 'busy',
}
const getUserStatusFromCode = (code: number) =>
  codeMapUserStatus[code as keyof typeof codeMapUserStatus] ||
  codeMapUserStatus['0']

const codeMapFileState = {
  0: 'waiting',
  1: 'waiting',
  2: 'started',
  3: 'success',
  4: 'stopped',
  5: 'stopped',
  6: 'failure',
}
const getFileStateFromCode = (code: number) =>
  codeMapFileState[code as keyof typeof codeMapFileState] ||
  codeMapFileState['0']

// Rejection reason for an in-flight UC sign-in that is superseded by a later
// disconnect()/connect(). AuthUC treats it specially (no failure, no retry):
// a newer attempt or a teardown already owns the state. ucclient.signOut()
// drops the sign-in callbacks and its 30s timeout without settling the promise,
// so without this the connect() promise would dangle forever and pin ucState
// on 'connecting' (BUG-1256).
export const ucSignInSupersededError = new Error('UC sign-in superseded')

export class UC extends EventEmitter {
  client: UcChatClient
  private rejectPendingConnect?: (reason?: unknown) => void
  private signedInRpc?: { onError?: () => void }
  constructor() {
    super()
    const logger = new Logger('all')
    this.client = new ChatClient(logger)

    this.client.setEventListeners({
      forcedSignOut: this.onConnectionStopped,
      buddyStatusChanged: this.onUserUpdated,
      receivedTyping: undefined,
      receivedText: this.onTextReceived,
      fileReceived: this.onFileReceived,
      fileInfoChanged: this.onFileProgress,
      fileTerminated: this.onFileFinished,
      invitedToConference: this.onGroupInvited,
      conferenceMemberChanged: this.onGroupUpdated,
    })

    // BUG-1256: on a switch-while-connecting (e.g. tapping another account's chat
    // message while the current one is still signing in), a stale RPC from the
    // torn-down session makes ucclient run _forcedSignOut. It resets the shared
    // client and clears its own 30s sign-in timeout, but only raises the
    // forcedSignOut event when already signed in (status 3) - an in-flight sign-in
    // is dropped without settling connect()'s promise, so it hangs until the
    // AuthUC watchdog. Wrap _forcedSignOut to reject the pending connect so AuthUC
    // fails fast and retries immediately instead of waiting out the watchdog.
    const client = this.client as unknown as {
      _forcedSignOut: (code: number, message: string) => void
    }
    const forcedSignOut = client._forcedSignOut.bind(this.client)
    client._forcedSignOut = (code, message) => {
      forcedSignOut(code, message)
      const reject = this.rejectPendingConnect
      if (reject) {
        this.rejectPendingConnect = undefined
        reject(new Error(`UC forced sign-out during sign-in (code: ${code})`))
      }
    }
  }

  onConnectionStopped: UcListeners['forcedSignOut'] = ev => {
    this.emit('connection-stopped', ev)
  }

  onUserUpdated: UcListeners['buddyStatusChanged'] = ev => {
    if (!ev) {
      return
    }

    this.emit('user-updated', {
      id: ev.user_id,
      name: ev.name,
      avatar: ev.profile_image_url,
      status: getUserStatusFromCode(ev.status),
      statusText: ev.display,
    })
  }

  onTextReceived: UcListeners['receivedText'] = ev => {
    if (!ev || !ev.sender) {
      return
    }

    // handle update message on list webchat
    // this.emit('received-webchat-text', {
    //   conf_id: ev.conf_id,
    //   text: ev.text,
    // })

    if (ev.conf_id) {
      this.emit('group-chat-created', {
        id: ev.received_text_id,
        group: ev.conf_id,
        text: ev.text,
        creator: ev.sender.user_id,
        created: ev.sent_ltime,
        conf_id: ev.conf_id,
      })
    } else {
      this.emit('buddy-chat-created', {
        id: ev.received_text_id,
        text: ev.text,
        creator: ev.sender.user_id,
        created: ev.sent_ltime,
      })
    }
  }

  onFileReceived: UcListeners['fileReceived'] = ev => {
    if (!ev || !ev.fileInfo) {
      return
    }
    const fileType = formatFileType(ev.fileInfo.name)
    const file = {
      id: ev.fileInfo.file_id,
      name: ev.fileInfo.name,
      size: ev.fileInfo.size,
      incoming: true,
      state: getFileStateFromCode(ev.fileInfo.status),
      transferPercent: ev.fileInfo.progress,
      fileType,
      topic_id: ev.topic_id,
    }

    this.emit('file-received', file)

    if (ev.conf_id) {
      this.emit('group-chat-created', {
        id: ev.text_id,
        creator: ev.fileInfo.target.user_id,
        group: ev.conf_id,
        file: file.id,
        text: file.name,
        created: ev.sent_ltime,
      })
    } else {
      this.emit('buddy-chat-created', {
        id: ev.text_id,
        creator: ev.fileInfo.target.user_id,
        file: file.id,
        text: file.name,
        created: ev.sent_ltime,
      })
    }
  }

  onFileProgress: UcListeners['fileInfoChanged'] = ev => {
    if (!ev || !ev.fileInfo) {
      return
    }

    this.emit('file-progress', {
      id: ev.fileInfo.file_id,
      state: getFileStateFromCode(ev.fileInfo.status),
      transferPercent: ev.fileInfo.progress,
    })
  }

  // accepted, refused or cancelled in this app run: never offer these again
  private endedFiles = new Set<string>()
  onFileFinished: UcListeners['fileTerminated'] = ev => {
    if (!ev || !ev.fileInfo) {
      return
    }
    this.endedFiles.add(ev.fileInfo.file_id)

    this.emit('file-finished', {
      id: ev.fileInfo.file_id,
      state: getFileStateFromCode(ev.fileInfo.status),
      transferPercent: ev.fileInfo.progress,
    })
  }

  onGroupInvited: UcListeners['invitedToConference'] = ev => {
    if (!ev || !ev.conference) {
      return
    }
    // webchat: invited from guest
    const isWebchat = ev.conference.invite_properties?.webchatfromguest
    const c = ev.conference
    const myId = this.client.getProfile()?.user_id
    const info = groupInviteInfo(c, myId)
    this.emit('chat-group-invited', {
      id: ev.conference.conf_id,
      name: info.name,
      inviter: info.inviter,
      replay: !isWebchat && isInviteReplay(c, myId),
      members: ev.conference.user || [],
      webchat: isWebchat ? ev.conference : null,
    })
  }

  onGroupUpdated: UcListeners['conferenceMemberChanged'] = ev => {
    if (!ev || !ev.conference) {
      return
    }
    // webchat: update webchat
    const isWebchat = ev.conference.invite_properties?.webchatfromguest
    const name =
      (ev.conference?.subject || ev.conference.creator?.user_name || '') +
      (isWebchat ? ' - Webchat' : '')
    if (ev.conference.conf_status === 0) {
      // logic if webchat user will be close via button
      if (isWebchat) {
        this.emit('chat-group-updated', {
          id: ev.conference.conf_id,
          name,
          jointed: false,
          webchat: isWebchat ? ev.conference : null,
        })
      } else {
        this.emit('chat-group-revoked', {
          id: ev.conference.conf_id,
        })
      }
      return
    }

    this.emit('chat-group-updated', {
      id: ev.conference.conf_id,
      name,
      jointed: ev.conference.conf_status === 2,
      members: (ev.conference.user || [])
        .filter(user => user.conf_status === 2)
        .map(user => user.user_id),
      webchat: isWebchat ? ev.conference : null,
    })
  }

  connect = (
    a: Account,
    ucBaseUrl: string,
    ucPath: string,
    // refused instead of kicking another signed-in device
    modest?: boolean,
  ) => {
    // Settle any pending sign-in before starting a new one so its promise can't
    // dangle when the shared ucclient is reused across accounts (BUG-1256).
    this.settlePendingConnect()
    // PBX の MFA のトークン（PAL と同じく埋め込み元の指定が優先）。UC も同じトークンで MFA を飛ばす
    const deviceToken =
      embedApi._palParams?.['device_token'] ||
      ctx.account.findDataSync(a)?.palParams?.['device_token']
    return new Promise((resolve, reject) => {
      this.rejectPendingConnect = reject
      this.client.signIn(
        ucBaseUrl,
        ucPath,
        a.pbxTenant,
        a.pbxUsername,
        a.pbxPassword,
        {
          ...(a.pbxPasswordHash ? { passwordMd5: a.pbxPasswordHash } : {}),
          ...(deviceToken ? { device_token: deviceToken } : {}),
          ...(modest ? { modest } : {}),
        },
        () => {
          this.rejectPendingConnect = undefined
          // ucclient forgets the socket when it closes it itself, e.g. on a ping timeout
          this.signedInRpc = (
            this.client as unknown as { _rpc?: { onError?: () => void } }
          )._rpc
          resolve(undefined)
        },
        (err: Error) => {
          this.rejectPendingConnect = undefined
          reject(err)
        },
      )
    })
  }

  disconnect = () => {
    // signOut() drops the pending sign-in callbacks and its timeout without
    // settling the promise, so reject it first to avoid a permanent hang.
    this.settlePendingConnect()
    this.skipLogoutIfRpcNotOpen()
    this.ignoreLateSocketError()
    try {
      this.client.signOut()
    } catch (err) {
      // The guard above should have prevented this. If a future ucclient
      // reshuffle routes the Logout past it, still finish the teardown here so
      // the shared client is not left wedged mid-sign-out.
      console.error('UC debug: signOut threw, forcing teardown', err)
      this.forceSignedOut()
    }
  }

  // ucclient.signOut() sends its Logout through the jsonrpc notification path,
  // the only send path without an isOpen() guard (_sendMethod has one). Tearing
  // the session down while the UC websocket is still CONNECTING makes the react
  // native WebSocket.send() throw INVALID_STATE_ERR, and that throw escapes
  // signOut() before it resets _signInStatus and runs _signedOut(): the socket,
  // the sign-in timeout and the previous account state leak into the next
  // sign-in, which then fails with 'Now in sign-in process' (BUG-1256). Mute the
  // send while the rpc is not open - the Logout cannot be delivered anyway and
  // the server sees the close that _signedOut() does right after - so signOut()
  // completes its teardown. The rpc object belongs to that one sign-in and is
  // dropped by _signedOut(), so muting it cannot affect a later connect.
  private skipLogoutIfRpcNotOpen = () => {
    const client = this.client as unknown as {
      _rpc?: {
        isOpen?: () => boolean
        send: (msg: string) => void
      }
    }
    const rpc = client._rpc
    if (!rpc) {
      return
    }
    // isOpen() is the same check the guarded _sendMethod path uses, so it holds
    // for both the websocket and the ajax transport. It dereferences a socket
    // that close() may already have nulled, hence the try. Only a proven-open
    // rpc keeps its send, so a future ucclient change cannot silently bring the
    // throw back.
    let isOpen = false
    try {
      isOpen = rpc.isOpen?.() === true
    } catch {
      isOpen = false
    }
    if (isOpen) {
      return
    }
    console.log('UC debug: skip Logout, rpc not open')
    rpc.send = () => {}
  }

  // Last resort when signOut() itself throws: reproduce the two steps it does
  // after sending Logout, so ucclient does not stay in the signing-in state that
  // makes every later sign-in fail with 'Now in sign-in process'.
  private forceSignedOut = () => {
    const client = this.client as unknown as {
      _signInStatus?: number
      _signedOut?: () => void
    }
    client._signInStatus = 0
    try {
      client._signedOut?.()
    } catch (err) {
      console.error('UC debug: forced teardown failed', err)
    }
  }

  // signOut() drops the socket's onClose but not onError: an old dead socket that errors
  // later would sign out the next session
  private ignoreLateSocketError = () => {
    const rpc = (this.client as unknown as { _rpc?: { onError?: () => void } })
      ._rpc
    for (const r of [rpc, this.signedInRpc]) {
      if (r) {
        r.onError = () => {}
      }
    }
  }

  private settlePendingConnect = () => {
    const reject = this.rejectPendingConnect
    if (!reject) {
      return
    }
    this.rejectPendingConnect = undefined
    reject(ucSignInSupersededError)
  }

  me = () => {
    const profile = this.client.getProfile() || {}
    const status = this.client.getStatus() || {}

    return {
      id: profile.user_id,
      name: profile.name,
      avatar: profile.profile_image_url,
      status: getUserStatusFromCode(status.status),
      statusText: status.display,
    }
  }

  saveProperties = (screened: boolean, user: (UcBuddyGroup | UcBuddy)[]) =>
    new Promise((resolve, reject) =>
      this.client.saveProperties(
        null,
        null,
        { screened, user },
        () => resolve(undefined),
        reject,
      ),
    )

  setStatus = (status: string, statusText: string) => {
    let num_status = '0'
    if (status === 'online') {
      num_status = '1'
    }
    if (status === 'busy') {
      num_status = '3'
    }
    return new Promise((resolve, reject) =>
      this.client.changeStatus(
        num_status,
        statusText,
        () => resolve(undefined),
        reject,
      ),
    )
  }

  getUsers = () => {
    const buddyList = this.client.getBuddylist()
    if (!buddyList || !Array.isArray(buddyList.user)) {
      return []
    }

    const buddyListFiltered: UcUser[] = []

    buddyList.user.forEach(user => {
      if (isUcBuddy(user)) {
        buddyListFiltered.push({
          id: user.user_id,
          name: user.name,
          avatar: user.profile_image_url,
          status: codeMapUserStatus['0'], // 'offline'
          statusText: '',
        })
      }
    })
    return buddyListFiltered
  }

  getProfile = () => this.client.getProfile()

  getConfigProperties = () => {
    if (!ctx.auth.ucConfig) {
      ctx.auth.ucConfig = this.client.getConfigProperties()
    }
    return ctx.auth.ucConfig
  }

  readUnreadChats = async (id: string) => {
    const res: UcReceieveUnreadText = await new Promise((resolve, reject) => {
      this.client.receiveUnreadText(resolve, reject)
    })
    const readRequiredMessageIds = res.messages
      .filter(msg => msg.requires_read && msg.sender?.user_id === id)
      .map(msg => msg.received_text_id)
    this.client.readText(readRequiredMessageIds)
  }

  getUnreadChats = async () => {
    const res: UcReceieveUnreadText = await new Promise((resolve, reject) => {
      this.client.receiveUnreadText(resolve, reject)
    })

    if (!res || !Array.isArray(res.messages)) {
      return []
    }

    const readRequiredMessageIds = res.messages
      .filter(msg => msg.requires_read)
      .map(msg => msg.received_text_id)
    const account = ctx.auth.signedInId
    const markRead = () => {
      if (ctx.auth.signedInId === account) {
        this.client.readText(readRequiredMessageIds)
      }
    }
    // not seen yet in the background: the server keeps them unread until the app is opened
    if (AppState.currentState === 'active') {
      markRead()
    } else {
      const l = AppState.addEventListener('change', state => {
        if (state === 'active') {
          l.remove()
          markRead()
        }
      })
    }

    return res.messages.map(msg => ({
      id: msg.received_text_id,
      text: msg.text,
      creator: msg.sender && msg.sender.user_id,
      created: msg.sent_ltime,
    }))
  }

  getBuddyChats = async (
    buddy: string,
    opts: {
      max?: number
      begin?: number
      end?: number
      asc?: boolean
    } = {},
  ) => {
    const res: UcSearchTexts = await new Promise((resolve, reject) =>
      this.client.searchTexts(
        {
          user_id: buddy,
          max: opts.max,
          begin: opts.begin,
          end: opts.end,
          asc: opts.asc,
        },
        resolve,
        reject,
      ),
    )

    if (!res || !Array.isArray(res.logs)) {
      return []
    }

    // the device clock may be wrong: the sender's wait is measured in server time
    const now = res.logs.some(l => l.ctype === 5 && l.sender?.user_id === buddy)
      ? await this.getServerNow()
      : Date.now()

    return res.logs.map(l => ({
      id: l.log_id,
      text: l.content,
      type: l.ctype,
      creator: l.sender.user_id,
      created: l.ltime,
      file: this.offerLateFile(l, buddy, now),
    }))
  }

  private getServerNow = () =>
    Promise.race([
      new Promise<number>(resolve =>
        (
          this.client as unknown as {
            getServerTime: (
              ok: (ev: { tstamp: number }) => void,
              err: () => void,
            ) => void
          }
        ).getServerTime(
          ev => resolve(ev.tstamp),
          () => resolve(Date.now()),
        ),
      ),
      waitTimeout(3000).then(() => Date.now()),
    ])

  // A file sent while UC was away comes only as a history record, and ucclient
  // makes a file to accept only from a live RecvText: make it here, so the chat
  // shows Accept as long as the sender still waits. Returns the file id.
  private offerLateFile = (l: UcMessageLog, buddy: string, now: number) => {
    const f = lateFileRecord(l, buddy, now, name =>
      ctx.chat.getTransferTimeout(formatFileType(name)),
    )
    if (!f) {
      return
    }
    const client = this.client as unknown as {
      getFileInfo: (id: string) => { file_id: string }
      _newFileInfo: (
        id: string,
        target: { tenant: string; user_id: string },
        isUpload: boolean,
        status: number,
        name: string,
        size: number,
        form: null,
        formData: null,
      ) => void
    }
    // already offered, taken or refused in this app run. A UC reconnect empties
    // ucclient's file table: a file still waiting is then offered again
    const known = ctx.chat.getFileById(f.id)
    if (
      known &&
      (known.state !== 'waiting' || client.getFileInfo(f.id).file_id)
    ) {
      return f.id
    }
    if (this.endedFiles.has(f.id)) {
      return f.id
    }
    const status = Constants.FILE_STATUS_UNACCEPTED
    client._newFileInfo(
      f.id,
      { tenant: f.tenant, user_id: buddy },
      false,
      status,
      f.name,
      f.size,
      null,
      null,
    )
    this.emit('file-received', {
      id: f.id,
      name: f.name,
      size: f.size,
      incoming: true,
      state: getFileStateFromCode(status),
      transferPercent: 0,
      fileType: formatFileType(f.name),
      topic_id: l.topic_id || '',
    })
    return f.id
  }

  getGroupChats = async (
    group: string,
    opts: {
      max?: number
      begin?: number
      end?: number
      asc?: boolean
    } = {},
  ) => {
    const res: UcSearchTexts = await new Promise((resolve, reject) =>
      this.client.searchTexts(
        {
          conf_id: group,
          max: opts.max,
          begin: opts.begin,
          end: opts.end,
          asc: opts.asc,
        },
        resolve,
        reject,
      ),
    )

    if (!res || !Array.isArray(res.logs)) {
      return []
    }

    return res.logs.map(l => ({
      id: l.log_id,
      text: l.content,
      type: l.ctype,
      creator: l.sender.user_id,
      created: l.ltime,
    }))
  }

  // design chat-send-failed: with UC not signed in, the client never calls back (iPhone:
  // Wi-Fi off, Send did nothing, later taps were dropped by the page's submitting flag); say no at once,
  // and give up after 20 s when the line drops mid-send
  private sendGuard = <T>(
    send: (ok: (v: T) => void, no: (e: unknown) => void) => void,
  ) =>
    new Promise<T>((resolve, reject) => {
      if (ctx.auth.ucState !== 'success') {
        reject(new Error('UC not signed in'))
        return
      }
      const t = setTimeout(() => reject(new Error('UC send timed out')), 20000)
      send(
        v => {
          clearTimeout(t)
          resolve(v)
        },
        e => {
          clearTimeout(t)
          reject(e)
        },
      )
    })

  sendBuddyChatText = (buddy: string, text: string) =>
    this.sendGuard((resolve, reject) =>
      this.client.sendText(
        encode(text),
        {
          user_id: buddy,
        },
        res =>
          resolve({
            id: res.text_id,
            text,
            creator: this.client.getProfile().user_id,
            created: res.ltime,
            ctype: Constants.CTYPE_TEXT,
          }),
        reject,
      ),
    )

  sendCallResult = (duration: number, target: string) => {
    const text = jsonSafe({ talklen: duration })
    return new Promise((resolve, reject) =>
      this.client.sendCallResult(
        { user_id: target },
        text,
        res =>
          resolve({
            id: res.text_id,
            text,
            creator: this.client.getProfile().user_id,
            created: res.ltime,
            ctype: Constants.CTYPE_CALL_RESULT,
          }),
        reject,
      ),
    )
  }

  sendGroupChatText = (group: string, text: string) =>
    this.sendGuard((resolve, reject) =>
      this.client.sendConferenceText(
        text,
        group,
        res =>
          resolve({
            id: res.text_id,
            text,
            creator: this.client.getProfile().user_id,
            created: res.ltime,
          }),
        reject,
      ),
    )

  createChatGroup = async (name: string, members: string[] = []) => {
    const res: {
      conference: UcConference
    } = await new Promise((resolve, reject) => {
      this.client.createConference(name, members, resolve, reject)
    })

    return {
      id: res.conference.conf_id,
      name: res.conference.subject,
      jointed: true,
    }
  }

  joinChatGroup = async (group: string) => {
    await new Promise((resolve, reject) => {
      this.client.joinConference(
        group,
        undefined,
        () => resolve(undefined),
        reject,
      )
    })

    return {
      id: group,
    }
  }

  getChatGroupInfo = (conf_id: string) => this.client.getConference(conf_id)
  answerWebchatConference = async (conf_id: string) => {
    await new Promise((resolve, reject) => {
      this.client.joinConference(
        conf_id,
        { exclusive: true },
        () => resolve(undefined),
        reject,
      )
    })
  }
  joinWebchatConference = async (conf_id: string) => {
    await new Promise((resolve, reject) => {
      this.client.joinConference(
        conf_id,
        { exclusive: false },
        () => resolve(undefined),
        reject,
      )
    })
  }
  leaveChatConference = async (conf_id: string, rejoinable: boolean) => {
    const result: UcResponseLeaveConf = await new Promise((resolve, reject) => {
      this.client.leaveConference({ conf_id, rejoinable }, resolve, reject)
    })
    return result
  }
  leaveChatGroup = async (group: string) => {
    await new Promise((resolve, reject) => {
      this.client.leaveConference(
        { conf_id: group, rejoinable: false },
        () => resolve(undefined),
        reject,
      )
    })

    return {
      id: group,
    }
  }

  inviteChatGroupMembers = (group: string, members: string[]) =>
    new Promise((resolve, reject) => {
      this.client.inviteToConference(
        group,
        members,
        () => resolve(undefined),
        reject,
      )
    })

  acceptFile = (file: string) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.responseType = 'blob'
      xhr.onload = () => {
        if (xhr.status === 200) {
          resolve(xhr.response)
        }
      }
      this.client.acceptFileWithXhr(file, xhr, reject)
    })

  rejectFile = async (file: { id?: string; file_id_target?: string[] }) => {
    if (file.file_id_target) {
      file.file_id_target.map(
        f =>
          new Promise((resolve, reject) => {
            this.client.cancelFile(f, (err?: Error) => {
              if (err) {
                reject(err)
              } else {
                resolve(undefined)
              }
            })
          }),
      )
    } else if (file.id) {
      return new Promise((resolve, reject) => {
        this.client.cancelFile(file.id || '', (err?: Error) => {
          if (err) {
            reject(err)
          } else {
            resolve(undefined)
          }
        })
      })
    }
    return
  }

  sendFile = async (user_id: string, file: Blob) => {
    let inputw: HTMLInputElement | undefined
    if (isWeb) {
      inputw = document.createElement('input')
      inputw.type = 'file'
      inputw.name = 'file'
      inputw.files = (() => {
        let b: DataTransfer | undefined
        if (window.DataTransfer) {
          b = new DataTransfer()
        } else if (window.ClipboardEvent) {
          b = new ClipboardEvent('').clipboardData || undefined
        }
        if (!b) {
          console.error('Can not set input.files: empty data transfer')
          return null
        }

        b.items.add(file as File)
        return b.files
      })()
      const form = document.createElement('form')
      form.appendChild(inputw)
    }

    let inputrn: object | undefined
    if (!isWeb) {
      const fd = new FormData()
      fd.append('file', {
        ...file,
        type: 'multipart/form-data',
      } as any)
      inputrn = {
        form: 'This is not a form element, see src/api/uc.ts for detail',
        files: [file],
        __rnFormData: fd,
      }
    }

    const res: UcSendFile = await new Promise((resolve, reject) =>
      this.client.sendFile(
        {
          user_id,
        },
        inputw || inputrn,
        resolve,
        reject,
      ),
    )
    return {
      file: {
        id: res.fileInfo.file_id,
        name: res.fileInfo.name,
        size: res.fileInfo.size,
        state: getFileStateFromCode(res.fileInfo.status),
        transferPercent: res.fileInfo.progress,
        topic_id: res.topic_id,
      },

      chat: {
        id: res.text_id,
        file: res.fileInfo.file_id,
        text: res.fileInfo.name,
        type: -1, // TODO:
        creator: this.client.getProfile().user_id,
        created: res.ltime,
      },
    }
  }

  sendFiles = async (conf_id: string, file: Blob) => {
    let inputw: HTMLInputElement | undefined
    if (isWeb) {
      inputw = document.createElement('input')
      inputw.type = 'file'
      inputw.name = 'file'
      inputw.files = (() => {
        let b: DataTransfer | undefined
        if (window.DataTransfer) {
          b = new DataTransfer()
        } else if (window.ClipboardEvent) {
          const e = new ClipboardEvent('')
          b = e.clipboardData || undefined
        }
        if (!b) {
          console.error('Can not set input.files: empty data transfer')
          return null
        }
        b.items.add(file as File)
        return b.files
      })()
      const form = document.createElement('form')
      form.appendChild(inputw)
    }

    let inputrn: object | undefined
    if (!isWeb) {
      const fd = new FormData()

      fd.append('file', {
        ...file,
        type: 'multipart/form-data',
      } as any)

      inputrn = {
        form: 'This is not a form element, see src/api/uc.ts for detail',
        files: [file],
        __rnFormData: fd,
      }
    }

    const res: UcSendFiles = await new Promise((resolve, reject) =>
      this.client.sendFiles(
        {
          conf_id,
          input: inputw || inputrn,
        },
        [file],
        resolve,
        reject,
      ),
    )
    const file_res = res.infoList[0]
    return {
      file: {
        id: file_res.fileInfo.file_id,
        name: file_res.fileInfo.name,
        // file_id_target: file_res.fileInfos.map(f => f.file_id),
        size: file_res.fileInfo.size,
        state: getFileStateFromCode(file_res.fileInfo.status),
        transferPercent: file_res.fileInfo.progress,
        topic_id: file_res.topic_id,
      } as ChatFile,

      chat: {
        id: file_res.text_id,
        file: file_res.fileInfo.file_id,
        text: file_res.fileInfo.name,
        type: -1, // TODO:
        creator: this.client.getProfile().user_id,
        created: file_res.ltime,
      },
    }
  }

  peekWebchatConferenceText = async (conf_id: string) => {
    const res: UcWebchatConferenceText = await new Promise((resolve, reject) =>
      this.client.peekWebchatConferenceText({ conf_id }, resolve, reject),
    )
    if (!res.messages.length) {
      return []
    }
    return res.messages.map(message => message.text)
  }
}

ctx.uc = new UC()
