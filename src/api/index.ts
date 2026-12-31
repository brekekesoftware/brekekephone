import { action } from 'mobx'
import { AppState } from 'react-native'

import { updatePhoneAppli } from '#/api/updatePhoneIndex'
import type {
  Conference,
  PbxEvent,
  PbxPal,
  Request,
  Session,
} from '#/brekekejs'
import { successConnectCheckPeriod } from '#/config'
import { clearAlreadyHistoryMap } from '#/stores/addCallHistory'
import { hasRingingCallWithSipPn } from '#/stores/AuthSIP'
import type { Call } from '#/stores/Call'
import { FileEvent } from '#/stores/chatStore'
import type { UcUser } from '#/stores/contactStore'
import { getPbxNameWithUpdateContact } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { sipErrorEmitter } from '#/stores/sipErrorEmitter'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { shouldNotifyGroupInvite } from '#/utils/chatRules'
import { replayIsJoined } from '#/utils/groupInvite'
import { decodeParkNumber } from '#/utils/parkNumber'
import { promptEnableLpc } from '#/utils/promptEnableLpc'
import { resetProcessedPn } from '#/utils/PushNotification-parse'
import { toBoolean } from '#/utils/string'
import { countNewVoicemails } from '#/utils/voicemailRows'

class Api {
  constructor() {
    ctx.pbx.on('connection-started', this.onPBXConnectionStarted)
    ctx.pbx.on('connection-stopped', this.onPBXConnectionStopped)
    ctx.pbx.on('connection-timeout', this.onPBXConnectionTimeout)
    ctx.pbx.on('user-calling', this.onPBXUserCalling)
    ctx.pbx.on('user-ringing', this.onPBXUserRinging)
    ctx.pbx.on('user-talking', this.onPBXUserTalking)
    ctx.pbx.on('user-holding', this.onPBXUserHolding)
    ctx.pbx.on('user-hanging', this.onPBXUserHanging)
    ctx.pbx.on('voicemail-updated', this.onVoiceMailUpdated)
    ctx.pbx.on('park-started', this.onPBXUserParkStarted)
    ctx.pbx.on('park-stopped', this.onPBXUserParkStopped)
    ctx.pbx.on('call-recording', this.onPbxCallRecording)
    ctx.pbx.on('pal-retrying', this.onPalRetrying)
    ctx.pbx.on('pal-retry-end', this.onPalRetryEnd)
    ctx.sip.on('connection-started', this.onSIPConnectionStarted)
    ctx.sip.on('connection-stopped', this.onSIPConnectionStopped)
    ctx.sip.on('connection-timeout', this.onSIPConnectionTimeout)
    ctx.sip.on('session-started', this.onSIPSessionStarted)
    ctx.sip.on('session-updated', this.onSIPSessionUpdated)
    ctx.sip.on('session-stopped', this.onSIPSessionStopped)
    ctx.uc.on('connection-stopped', this.onUCConnectionStopped)
    ctx.uc.on('user-updated', this.onUCUserUpdated)
    ctx.uc.on('buddy-chat-created', this.onBuddyChatCreated)
    ctx.uc.on('group-chat-created', this.onGroupChatCreated)
    ctx.uc.on('chat-group-invited', this.onChatGroupInvited)
    ctx.uc.on('chat-group-revoked', this.onChatGroupRevoked)
    ctx.uc.on('chat-group-updated', this.onChatGroupUpdated)
    ctx.uc.on('file-received', this.onFileReceived)
    ctx.uc.on('file-progress', this.onFileProgress)
    ctx.uc.on('file-finished', this.onFileFinished)
  }

  onPalRetrying = ({ id }: Request<keyof PbxPal>) => {
    if (id && !ctx.pbx.retryingRequests.includes(id)) {
      ctx.pbx.retryingRequests.push(id)
    }
  }
  onPalRetryEnd = ({ id }: Request<keyof PbxPal>) => {
    if (id) {
      ctx.pbx.retryingRequests = ctx.pbx.retryingRequests.filter(i => i !== id)
    }
  }

  @action onPBXConnectionStarted = async () => {
    console.log('PBX PN debug: set pbxState success')
    clearAlreadyHistoryMap()
    ctx.auth.pbxLoginSeq += 1
    ctx.auth.pbxState = 'success'
    ctx.auth.pbxTotalFailure = 0
    // Run pending custom-page work outside this MobX connection action.
    BackgroundTimer.setTimeout(ctx.auth.processPendingCustomPageEvents, 0)

    ctx.authSIP.renewKeyIfStale()
    ctx.authSIP.auth()
    ctx.sip.reconnectInCall()
    await ctx.auth.waitSip()

    await ctx.pbx.getConfig()
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return
    }

    if (!ctx.auth.userExtensionProperties) {
      updatePhoneAppli()
    }

    // handle pending request when pbx start
    ctx.pbx.retryRequests()
    // the PBX pushes the new voicemail count only when it changes: read it once now
    const accountId = ctx.auth.signedInId
    ctx.pbx
      .getVoicemails()
      .then(l =>
        ctx.call.setNewVoicemailCountOf(accountId, countNewVoicemails(l)),
      )
      .catch(err => console.error('getVoicemails on connect:', err))

    // when pbx reconnects due to timeout, we wait for successConnectCheckPeriod before
    // attempting to syncPnToken, getPbxConfig, and getPbxUsers again
    const now = Date.now()
    console.log(
      `PBX PN debug: onPBXConnectionStarted pbxConnectedAt=${ctx.auth.pbxConnectedAt} ,
      now=${now} successConnectCheckPeriod=${successConnectCheckPeriod} ,
      now - s.pbxConnectedAt=${now - ctx.auth.pbxConnectedAt} ms`,
    )
    if (
      ctx.auth.pbxConnectedAt &&
      now - ctx.auth.pbxConnectedAt < successConnectCheckPeriod
    ) {
      console.log(
        'PBX PN debug: onPBXConnectionStarted try to skip syncPnToken, getPbxConfig, getPbxUsers',
      )
      return
    }

    ctx.contact.loadContacts()
    // load list local  when pbx start
    // set default pbxLocalAllUsers = true
    if (ca.pbxLocalAllUsers === undefined) {
      ca.pbxLocalAllUsers = true
    }
    if (ctx.auth.isBigMode() || !ca.pbxLocalAllUsers) {
      if (ca.ucEnabled) {
        ctx.user.loadUcBuddyList()
      } else {
        ctx.user.loadPbxBuddyList()
      }
    } else {
      ctx.contact.getPbxUsers()
    }
    ctx.contact.loadPickupGroup()
    if (ctx.auth.isSignInByNotification) {
      return
    }
    if (ctx.auth.pbxLoginFromAnotherPlace) {
      console.log(
        'pbxLoginFromAnotherPlace debug: stop sync pn token when pbx login from another place',
      )
      return
    }
    ctx.pnToken.sync(ca).then(() => {
      console.log(
        `LPC prompt debug: calling promptEnableLpc user=${ca.pbxUsername}`,
      )
      try {
        promptEnableLpc(ca)
      } catch (err) {
        console.error('LPC prompt debug: caught error', err)
      }
      return ctx.pnToken.syncForAllAccounts()
    })

    ctx.auth.pbxConnectedAt = Date.now()
  }
  onPBXConnectionStopped = () => {
    ctx.auth.pbxState = 'stopped'
    ctx.auth.pbxTotalFailure += 1
    ctx.auth.pbxConnectedAt = 0
  }
  onPBXConnectionTimeout = () => {
    ctx.auth.pbxState = 'failure'
    ctx.auth.pbxTotalFailure += 1
    ctx.auth.pbxConnectedAt = 0
    ctx.authPBX.auth()
  }
  onPBXUserCalling = (ev: UserTalkerEvent) => {
    ctx.contact.setTalkerStatus(ev.user, ev.talker, 'calling')
  }
  onPBXUserRinging = (ev: UserTalkerEvent) => {
    ctx.contact.setTalkerStatus(ev.user, ev.talker, 'ringing', ev)
  }
  onPBXUserTalking = (ev: UserTalkerEvent) => {
    ctx.contact.setTalkerStatus(ev.user, ev.talker, 'talking')
  }
  onPBXUserHolding = (ev: UserTalkerEvent) => {
    ctx.contact.setTalkerStatus(ev.user, ev.talker, 'holding')
  }
  onPBXUserHanging = (ev: UserTalkerEvent) => {
    ctx.contact.setTalkerStatus(ev.user, ev.talker, '')
  }
  onVoiceMailUpdated = (ev: { new: number }) => {
    ctx.call.setNewVoicemailCountOf(ctx.auth.signedInId, ev?.new || 0)
  }
  onPBXUserParkStarted = (parkNumber: string) => {
    console.log('onPBXUserParkStarted', parkNumber)
    ctx.call.addParkNumber(decodeParkNumber(parkNumber))
  }
  onPBXUserParkStopped = (parkNumber: string) => {
    console.log('onPBXUserParkStopped', parkNumber)
    ctx.call.removeParkNumber(decodeParkNumber(parkNumber))
  }
  onPbxCallRecording = (ev: PbxEvent['callRecording']) => {
    ctx.call.calls
      .find(item => item.pbxTalkerId === ev.talker_id)
      ?.updateRecordingStatus(toBoolean(ev.status))
  }
  @action onSIPConnectionStarted = () => {
    console.log('SIP PN debug: set sipState success')
    sipErrorEmitter.removeAllListeners()
    ctx.auth.sipState = 'success'
    ctx.auth.sipTotalFailure = 0
    ctx.authSIP.renewKeyIfStale()
    ctx.authPBX.auth()
  }
  onSIPConnectionStopped = (e: { reason: string; response: string }) => {
    console.log('SIP PN debug: set sipState failure stopped')
    resetProcessedPn()
    ctx.auth.sipState = 'failure'
    ctx.auth.sipTotalFailure += 1
    // this is the failure path that actually runs for a PN-driven sip connect, keep the
    // guard in sync with AuthSIP.onSipFailure: dropping the PN token while the call is
    // still ringing stops every retry until the app becomes active
    if (ctx.auth.sipTotalFailure > 3 && !hasRingingCallWithSipPn()) {
      ctx.auth.sipPn = {}
    }
    if (ctx.auth.sipState === 'failure') {
      ctx.authSIP.auth()
    }
  }
  onSIPConnectionTimeout = () => {
    console.log('SIP PN debug: set sipState failure timeout')
    ctx.auth.sipState = 'failure'
    ctx.auth.sipTotalFailure += 1
    ctx.sip.stopWebRTC()
    ctx.authSIP.auth()
  }

  onSIPSessionStarted = async (c: Call) => {
    if (c.partyNumber === '8') {
      c.partyName = intl`Voicemail`
    }
    if (!c.partyName) {
      c.partyName =
        (await getPbxNameWithUpdateContact(c.partyNumber)) || c.partyNumber
    }
    // board incoming-passed: the name look-up above can end after the real caller of a passed-on
    // call was found; keep the real caller, not the colleague's name (Samsung woken by a push 12-20)
    Object.assign(c, ctx.sip.passedOnOf(c.id))
    ctx.call.onCallUpsert(c)
  }
  onSIPSessionUpdated = (call: Call) => {
    ctx.call.onCallUpsert(call)
  }
  onSIPSessionStopped = (rawSession: Session) => {
    ctx.call.onCallRemove(rawSession)
  }

  onUCConnectionStopped = () => {
    ctx.auth.ucState = 'stopped'
  }
  onUCConnectionTimeout = () => {
    ctx.auth.ucState = 'failure'
    ctx.auth.ucTotalFailure += 1
    ctx.authUC.auth()
  }
  private ucUserUpdates: UcUser[] = []
  onUCUserUpdated = (ev: UcUser) => {
    // the server sends all statuses in one message and the library calls this once per user,
    // so one update per user redraws the users page N times and freezes it at 100+ users
    if (!this.ucUserUpdates.length) {
      Promise.resolve().then(this.flushUcUserUpdates)
    }
    this.ucUserUpdates.push(ev)
  }
  private flushUcUserUpdates = action(() => {
    const updates = this.ucUserUpdates.splice(0)
    ctx.contact.updateUcUsers(updates)
    updates.forEach(ev =>
      ctx.user.updateStatusBuddy(ev.id, ev.status, ev.avatar),
    )
  })
  onBuddyChatCreated = (chat: {
    id: string
    creator: string
    text?: string
    type: number
    file?: string
    created: number
    conf_id: string
  }) => {
    if (!ctx.auth.signedInId) {
      return
    }
    ctx.chat.pushMessages(chat.creator, chat, true)
  }

  onGroupChatCreated = (chat: {
    id: string
    group: string
    creator: string
    text?: string
    type: number
    file?: string
    created: number
  }) => {
    if (!ctx.auth.signedInId) {
      return
    }
    ctx.chat.pushMessages(chat.group, chat, true)
  }

  onChatGroupInvited = (group: {
    id: string
    name: string
    inviter: string
    replay: boolean
    members: string[]
    webchat: Conference
  }) => {
    const { replay, ...g } = group
    // A new UC session puts me back to 'invited' in each group I was in (iPhone asked
    // 'Do you want
    // to join?' for a joined group, and Cancel there leaves it). A group I had
    // joined (a saved group row) is joined again quietly; if that fails it stays an invite.
    if (
      replay &&
      replayIsJoined(g.id, ctx.auth.getCurrentData()?.recentChats)
    ) {
      ctx.uc
        .joinChatGroup(g.id)
        .then(() => {
          ctx.chat.upsertGroup({ ...g, jointed: true })
          // the Chat list row needs the last message (board chat-list 'Misaki: …');
          // it is not loaded until the group is opened
          return ctx.uc
            .getGroupChats(g.id, { max: 1 })
            .then(chats => ctx.chat.addLoadedMessages(g.id, chats))
            .catch(() => undefined)
        })
        .catch(() => ctx.chat.upsertGroup(g))
      return
    }
    const self = ctx.auth.getCurrentAccount()?.pbxUsername ?? ''
    const known = !!ctx.chat.getGroupById(g.id)
    const isNew = !replay && !g.webchat && !known
    ctx.chat.upsertGroup(g)
    // not in front: a phone notice too (the in-app invite notice is not seen then)
    if (
      shouldNotifyGroupInvite({
        appState: AppState.currentState,
        inviter: g.inviter,
        self,
        known,
      })
    ) {
      ctx.chat.pushChatNotification(
        g.name,
        intl`Group chat invited by ${g.inviter}`,
        g.id,
        true,
        self,
      )
    }
    if (isNew) {
      ctx.chat.noteInvite(g.id)
    }
  }
  onChatGroupUpdated = (group: {
    id: string
    name: string
    jointed: boolean
    members: string[]
    webchat: Conference
  }) => {
    ctx.chat.upsertGroup(group)
  }
  onChatGroupRevoked = (group: { id: string }) => {
    ctx.chat.removeGroup(group.id)
  }
  onFileReceived = (file: {
    id: string
    name: string
    size: number
    incoming: boolean
    state: string
    transferPercent: number
  }) => {
    ctx.chat.upsertFile(file)
  }
  onFileProgress = (file: {
    id: string
    state: string
    transferPercent: number
  }) => {
    ctx.chat.upsertFile(file, FileEvent.onFileProgress)
  }
  onFileFinished = (file: {
    id: string
    state: string
    transferPercent: number
  }) => {
    ctx.chat.upsertFile(file)
  }
}

new Api()

interface UserTalkerEvent {
  user: string
  talker: string
  role?: string
  other?: string
}
