import type { IReactionDisposer } from 'mobx'
import { action, autorun, observable, observableShallow } from 'mobx'
import { Platform } from 'react-native'
import RNCallKeep from 'react-native-callkeep'

import type { Session, SessionStatus } from '#/brekekejs'
import { defaultTimeout, isIos } from '#/config'
import { embedApi } from '#/embed/embedApi'
import { isEmbed } from '#/embed/polyfill'
import type { CallStore } from '#/stores/callStore'
import { getPbxName, getPbxNameWithUpdateContact } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { compareSemVer } from '#/stores/debugStore'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { isPbxDown } from '#/utils/colleaguesView'
import { jsonSafe } from '#/utils/jsonSafe'
import { readFields } from '#/utils/observableFields'
import { encodeParkNumber } from '#/utils/parkNumber'
import { checkPermForCall } from '#/utils/permissions'
import { waitTimeout } from '#/utils/waitTimeout'

// BUG-1224: iOS 26.0–26.4.1 removed the multi-call "End & Answer" popup;
// Apple restored it in 26.4.2 (confirmed empirically). Behavior may toggle
// in future minor releases, so we gate to all iOS 26+ — it's no-op when
// the popup exists (iOS already cancels outgoing via End-and-Answer;
// o.hangup self-guards via isAboutToHangup) and only effective when popup
// is gone.
const isIosBug1224Affected =
  isIos && compareSemVer(String(Platform.Version), '26') >= 0

export class Call {
  constructor(private store: CallStore) {}
  line?: string
  rawSession?: Session

  @observable accessor earlyMedia: MediaStream | null = null
  @observable accessor withSDP: boolean = false
  @observable accessor withSDPControls: boolean = false
  @observable accessor sessionStatus: SessionStatus = 'dialing'
  @observable accessor id = ''
  @observable accessor pnId = ''
  @observable accessor partyNumber = ''
  @observable accessor partyImageUrl = ''
  @observable accessor partyImageSize = ''
  @observable accessor sipRingingImageUrl = ''
  @observable accessor sipRingingImageSize = ''
  @observable accessor talkingImageUrl = ''
  @observable accessor urlInfo = ''
  @observable accessor partyName = ''
  // the colleague who passed this call on (board incoming-passed), name (ext)
  @observable accessor passedBy = ''
  @observable accessor pbxTenant = ''
  @observable accessor pbxRoomId = ''
  @observable accessor pbxTalkerId = ''
  @observable accessor pbxUsername = ''
  @observable accessor isFrontCamera = true
  @observable accessor callConfig: CallConfig = {}
  @observable accessor rqLoadings: { [k: string]: boolean } = {
    hold: false,
    record: false,
  }
  @observable accessor ringtoneFromSip = ''

  phoneappliUsername = ''
  phoneappliAvatar = ''
  getDisplayName = () =>
    this.partyName ||
    getPbxName({ partyNumber: this.partyNumber }) ||
    this.partyNumber ||
    this.pbxTalkerId ||
    this.id
  getDisplayNameAsync = async () =>
    this.partyName ||
    (await getPbxNameWithUpdateContact(this.partyNumber)) ||
    this.partyNumber ||
    this.pbxTalkerId ||
    this.id
  // the caller name + number last sent to CallKit / the android ring page
  sentCallerName = ''
  createdAt = Date.now()
  // ios auto answer
  isAutoAnswer = false
  isAudioActive = false
  partyAnswered = false

  @observable accessor incoming = false
  @observable accessor answered = false
  @observable accessor answeredAt = 0

  getDuration = () => this.answeredAt && Date.now() - this.answeredAt

  callkeepUuid = ''
  callkeepAlreadyAnswered = false
  // set when callStore turned the speaker off for this answered call (ISSGENERAL-012)
  speakerOffPending = false
  callkeepAlreadyRejected = false
  // fix bug ios turn off pn on the server side side
  bugIosOffPnServer = false

  answerVideoEnabled?: boolean

  @action
  answer = async (
    options?: { ignoreNav?: boolean },
    videoEnabled?: boolean,
    videoOptions?: object,
    exInfo?: string,
  ) => {
    // BUG-1224: see isIosBug1224Affected at module top for rationale + range.
    // Simulate the missing iOS multi-call popup default action ("End & Answer")
    // by hanging up not-yet-answered outgoing siblings on answer.
    if (isIosBug1224Affected && this.incoming) {
      this.store.calls
        .filter(
          o =>
            o.id !== this.id &&
            !o.incoming &&
            !o.answered &&
            !o.isAboutToHangup,
        )
        .forEach(o => o.hangup())
    }
    this.answerVideoEnabled = videoEnabled
    this.holding = false
    this.answered = true
    this.store.setCurrentCallId(this.id)
    this.answerCallKeep()
    const ignoreNav = options?.ignoreNav
    if (options) {
      delete options.ignoreNav
    }
    ctx.sip.phone?.answer(
      this.id,
      options,
      videoEnabled || this.remoteVideoEnabled,
      videoOptions,
      exInfo || 'answered',
    )
    // should hangup call if user don't allow permissions for call before answering
    // app will be forced to restart when you change the privacy settings
    // https://stackoverflow.com/a/31707642/25021683
    if (isIos && !(await checkPermForCall(true, false))) {
      this.hangupWithUnhold()
      return
    }
    if (!ignoreNav) {
      ctx.nav.goToPageCallManage()
    }
  }
  answerCallKeep = async () => {
    // BUG-1219: don't steal focus if another call is already ongoing — would
    // trigger updateBackgroundCalls to spuriously hold user's chosen call.
    const otherCallIsOngoing =
      !!this.store.ongoingCallId && this.store.ongoingCallId !== this.id
    if (!otherCallIsOngoing) {
      this.store.setCurrentCallId(this.id)
    }
    // this wait timeout was added intentionally to prevent interacting with callkeep too quick
    // but not sure if it actually improves any?
    await waitTimeout()
    if (!this.callkeepUuid) {
      return
    }
    this.callkeepAlreadyAnswered = true
    if (this.incoming) {
      RNCallKeep.answerIncomingCall(this.callkeepUuid)
    } else {
      RNCallKeep.reportConnectedOutgoingCallWithUUID(this.callkeepUuid)
    }
    // BUG-1219: skip "make me active" if user moved to another call during
    // waitTimeout. updateBackgroundCalls (debounced) will hold this one later.
    if (this.store.ongoingCallId !== this.id) {
      return
    }
    RNCallKeep.setCurrentCallActive(this.callkeepUuid)
    RNCallKeep.setOnHold(this.callkeepUuid, false)
    BrekekeUtils.setOnHold(this.callkeepUuid, false)
    // telecom may keep the route of the call before until this call is active,
    // so the earpiece route set at SIP connect is set again here
    if (
      Platform.OS === 'android' &&
      this.speakerOffPending &&
      !this.store.isLoudSpeakerEnabled
    ) {
      RNCallKeep.toggleAudioRouteSpeaker(this.callkeepUuid, false)
    }
    this.speakerOffPending = false
  }

  isAboutToHangup = false
  hangupWithUnhold = async () => {
    if (this.isAboutToHangup) {
      return
    }
    this.isAboutToHangup = true
    if (this.holding && !this.rqLoadings['hold']) {
      await this.toggleHold().then(
        success =>
          !success &&
          console.error(
            'hangupWithUnhold: failed to unhold, possible issue with pbx connection',
          ),
      )
      await waitTimeout()
    }
    ctx.sip.hangupSession(this.id, true)
  }

  // to use in embed api and hang up special transfer case
  hangup = () => {
    this.isAboutToHangup = true
    ctx.sip.hangupSession(this.id)
  }

  @observable accessor videoSessionId = ''
  @observable accessor localVideoEnabled = false
  @observable accessor mutedVideo = false
  getLocalVideoEnabled = () => this.localVideoEnabled && !this.mutedVideo
  getRemoteVideoEnabled = (user?: string) => {
    if (user) {
      return !this.remoteUserOptionsTable?.[user]?.muted?.videoClient
    }
    return this.videoClientSessionTable.some(
      v => !this.remoteUserOptionsTable?.[v.user]?.muted?.videoClient,
    )
  }

  toggleVideo = () => {
    const pbxUser = ctx.contact.getPbxUserById(this.partyNumber)
    const callerStatus = pbxUser?.talkers?.[0]?.status
    if (this.holding || callerStatus === 'holding') {
      return
    }
    if (this.localVideoEnabled) {
      this.mutedVideo = !this.mutedVideo
    } else {
      this.mutedVideo = false
      ctx.sip.enableLocalVideo(this.id)
    }
    ctx.sip.setMutedVideo(this.mutedVideo, this.id)
    // update UI for IncomingCallActivity
    BrekekeUtils.setIsVideoCall(
      this.callkeepUuid,
      this.localVideoEnabled,
      this.mutedVideo,
    )
  }
  @action toggleSwitchCamera = () => {
    if (this.localVideoEnabled && this.mutedVideo) {
      return
    }
    this.isFrontCamera = !this.isFrontCamera
    ctx.sip.switchCamera(this.id, this.isFrontCamera)
  }

  @observable accessor localStreamObject: MediaStream | null = null
  @observable accessor videoClientSessionTable: Array<
    Session & { vId: string }
  > = []
  @observable accessor remoteVideoEnabled = false
  // video was on at some time in this call (recents show a camera for it)
  hadVideo = false
  @observable accessor videoStreamActive: (Session & { vId: string }) | null =
    null
  @observable accessor remoteUserOptionsTable: {
    [key: string]: {
      withVideo: boolean
      exInfo: string
      muted: {
        main?: boolean
        videoClient?: boolean
      }
    }
  } = {}
  voiceStreamObject: MediaStream | null = null

  @action updateVideoStreamActive = stream => {
    this.videoStreamActive = stream
  }

  @action updateVideoStreamFromNative = vId => {
    const item = this.videoClientSessionTable.find(v => v.vId === vId)
    item && this.updateVideoStreamActive(item)
  }

  @observable accessor muted = false
  @action toggleMuted = () => {
    this.muted = !this.muted
    if (this.callkeepUuid) {
      RNCallKeep.setMutedCall(this.callkeepUuid, this.muted)
      BrekekeUtils.setIsMute(this.callkeepUuid, this.muted)
    }
    return ctx.sip.setMuted(this.muted, this.id)
  }

  @observable accessor recording = false
  @action updateRecordingStatus = (status: boolean) => {
    this.recording = status
    BrekekeUtils.setRecordingStatus(this.callkeepUuid, this.recording)
  }
  @action toggleRecording = () => {
    this.rqLoadings['record'] = true
    BrekekeUtils.updateRqStatus(this.callkeepUuid, 'record', true)
    const fn = this.recording
      ? ctx.pbx.stopRecordingTalker
      : ctx.pbx.startRecordingTalker
    this.recording = !this.recording
    return fn(this.pbxTenant, this.pbxTalkerId)
      .then(this.onToggleRecordingFailure)
      .catch(this.onToggleRecordingFailure)
  }
  @action private onToggleRecordingFailure = (err: Error | boolean) => {
    this.rqLoadings['record'] = false
    BrekekeUtils.updateRqStatus(this.callkeepUuid, 'record', false)
    if (err === true) {
      return
    }
    this.recording = !this.recording
  }

  @observable accessor holding = false
  @observable accessor heldAt = 0
  private heldBefore = 0
  private prevHolding = false
  // TODO: make this more generic to support all pal functions
  pendingRequestIds: string[] = []
  lastHoldToggle = 0
  toggleHoldWithCheck = () => {
    if (this.isAboutToHangup) {
      return
    }
    const now = Date.now()
    if (now - this.lastHoldToggle < defaultTimeout) {
      console.log(
        'toggleHoldWithCheck: debounced, time since last toggle:',
        now - this.lastHoldToggle,
      )
      return
    }
    this.lastHoldToggle = now
    this.toggleHold()
  }

  @action cancelPendingRequest = () => {
    this.pendingRequestIds.forEach(id => {
      ctx.pbx.cancelRequest(id)
    })
    this.pendingRequestIds = []
    // BUG-1219: defensive clear loading — toggleHold pushes requestId AFTER
    // await, so a remote BYE racing with that push leaves the PAL promise
    // hanging and native loading indicator stuck.
    Object.keys(this.rqLoadings).forEach(k => {
      if (!this.rqLoadings[k]) {
        return
      }
      this.rqLoadings[k] = false
      if (this.callkeepUuid) {
        BrekekeUtils.updateRqStatus(this.callkeepUuid, k, false)
      }
    })
  }

  private toggleHoldLoading = (isLoading: boolean) => {
    this.rqLoadings['hold'] = isLoading
    BrekekeUtils.updateRqStatus(this.callkeepUuid, 'hold', isLoading)
  }

  @action private toggleHold = async () => {
    this.toggleHoldLoading(true)
    const fn = this.holding ? 'unhold' : 'hold'
    this.heldBefore = this.heldAt
    this.setHoldWithCallkeep(fn === 'hold')
    if (!this.isAboutToHangup && fn === 'unhold') {
      this.store.setCurrentCallId(this.id)
    }
    if (
      isPbxDown(ctx.auth.pbxState, ctx.auth.pbxTotalFailure) ||
      ctx.auth.hasInternetConnected === false
    ) {
      // PBX not reached: fail at once with the toast (a parked PAL timeout shows nothing)
      return this.onToggleHoldFailure(
        Object.assign(new Error('PBX not reached'), { code: 'PBX_DOWN' }),
      )
    }
    const res = await ctx.pbx[`${fn}Talker`](this.pbxTenant, this.pbxTalkerId)
    const { promise, requestId } = res
    if (requestId) {
      this.pendingRequestIds.push(requestId)
    }
    return promise
      .then(this.onToggleHoldSuccess)
      .catch(this.onToggleHoldFailure)
  }

  private onToggleHoldSuccess = () => {
    this.toggleHoldLoading(false)
    BrekekeUtils.setOnHold(this.callkeepUuid, this.holding)
    if (!this.holding && !this.mutedVideo) {
      ctx.sip.enableLocalVideo(this.id)
    }
  }
  @action private onToggleHoldFailure = (err: Error | boolean) => {
    const isRetryableError =
      err && typeof err === 'object' ? ctx.pbx.isPalTimeoutError(err) : false

    if (!isRetryableError) {
      this.toggleHoldLoading(false)
    }

    if (err === true) {
      return true
    }
    if (!err) {
      return false
    }

    if (!isRetryableError) {
      const prevFn = this.holding ? 'hold' : 'unhold'
      this.setHoldWithCallkeep(prevFn === 'unhold')
      if (this.holding && this.heldBefore) {
        // the call never left hold: 'On hold 0:42' goes on, not back to 0:00
        this.heldAt = this.heldBefore
      }
      // the Android call screen's own toast: the same words as the JS toast
      // (utils/holdToast.ts, boards call-failed / call-resume-failed)
      BrekekeUtils.toast(
        this.callkeepUuid,
        prevFn === 'hold'
          ? intl`Could not hold: the connection failed. The call goes on.`
          : intl`Could not resume: the connection failed. The call is still on hold.`,
        '',
        'error',
      )
    }

    return true
  }
  private setHoldWithCallkeep = (holding: boolean) => {
    this.holding = holding
    this.heldAt = holding ? Date.now() : 0
    if (!this.callkeepUuid || this.isAboutToHangup) {
      return
    }
    // TODO:
    // might need to check if there wont be multiple calls holding=false
    RNCallKeep.setOnHold(this.callkeepUuid, holding)
    BrekekeUtils.setOnHold(this.callkeepUuid, holding)
  }
  @action setHoldWithoutCallKeep = async (hold: boolean) => {
    const act = hold ? 'hold' : 'unhold'
    try {
      const res = await ctx.pbx[`${act}Talker`](
        this.pbxTenant,
        this.pbxTalkerId,
      )
      const { promise, requestId } = res
      if (requestId) {
        this.pendingRequestIds.push(requestId)
      }
      const result = await promise
      if (result === true) {
        this.holding = hold
        this.heldAt = hold ? Date.now() : 0
        return true
      }
      return false
    } catch (err) {
      console.error(`setHoldWithoutCallKeep Failed to ${action} call:`, err)
      return false
    }
  }

  @observable accessor transferring = ''
  private prevTransferring = ''
  // board call-more all3: who was joined by 'Talk with all 3' (the PBX sends no
  // event when that person leaves, so it stays until a new transfer)
  @observable accessor joined = ''
  transferBlind = (number: string) => {
    ctx.nav.goToPageCallRecents()
    return ctx.pbx
      .transferTalkerBlind(this.pbxTenant, this.pbxTalkerId, number)
      .catch(this.onTransferFailure)
  }
  @action transferAttended = (number: string) => {
    this.joined = ''
    this.transferring = number
    // the Transferring screen names the target from the phonebook (csv:441)
    void ctx.contact.updateContact(number)
    // avoid issue no-voice if user set hold before
    this.setHoldWithCallkeep(false)
    ctx.nav.backToPageCallManage()
    return ctx.pbx
      .transferTalkerAttended(this.pbxTenant, this.pbxTalkerId, number)
      .catch(this.onTransferFailure)
  }
  @action private onTransferFailure = (err: Error) => {
    this.transferring = ''
  }

  @action stopTransferring = () => {
    this.prevTransferring = this.transferring
    this.transferring = ''
    // user cancel transfer and resume call -> unhold automatically from server side
    this.setHoldWithCallkeep(false)
    return ctx.pbx
      .stopTalkerTransfer(this.pbxTenant, this.pbxTalkerId)
      .catch(this.onStopTransferringFailure)
  }
  @action private onStopTransferringFailure = (err: Error) => {
    this.transferring = this.prevTransferring
    this.setHoldWithCallkeep(this.prevHolding)
  }

  @action conferenceTransferring = () => {
    this.joined = this.transferring
    this.prevTransferring = this.transferring
    this.transferring = ''
    this.prevHolding = this.holding
    this.setHoldWithCallkeep(false)
    return ctx.pbx
      .joinTalkerTransfer(this.pbxTenant, this.pbxTalkerId)
      .catch(this.onConferenceTransferringFailure)
  }
  @action private onConferenceTransferringFailure = (err: Error) => {
    this.joined = ''
    this.transferring = this.prevTransferring
    this.setHoldWithCallkeep(this.prevHolding)
  }

  @action park = (number: string) =>
    ctx.pbx
      .parkTalker(this.pbxTenant, this.pbxTalkerId, encodeParkNumber(number))
      .catch(this.onParkFailure)
  private onParkFailure = (err: Error) => {
    RnAlert.error({
      message: intlDebug`Could not park the call`,
      note: intl`The call stays with you. Try another park number.`,
      err,
    })
  }

  private _autorunEmitEmbed = false // check if autorun is already started
  private _disposeEmitEmbed?: IReactionDisposer // dispose autorun
  startEmitEmbed = () => {
    if (!isEmbed) {
      return
    }
    embedApi.emit('call', this)
    this._disposeEmitEmbed = autorun(() => {
      // accessor fields are prototype getters: rest-spread read none of them
      jsonSafe(readFields(this, ['store'])) // do not autorun on store
      if (!this._autorunEmitEmbed) {
        this._autorunEmitEmbed = true
        return
      }
      if (this.isAboutToHangup) {
        return
      }
      embedApi.emit('call_update', this)
    })
  }
  disposeEmitEmbed = () => {
    this._disposeEmitEmbed?.()
    this._disposeEmitEmbed = undefined
  }
  private embedEnded = false
  finishEmitEmbed = () => {
    if (!isEmbed || this.embedEnded) {
      return
    }
    this.embedEnded = true
    this.disposeEmitEmbed()
    embedApi.emit('call_end', this)
  }
}

export type CallConfig = {
  dtmf?: string
  hangup?: string
  hold?: string
  mute?: string
  park?: string
  record?: string
  speaker?: string
  transfer?: string
  video?: string
}
export type CallConfigKey = keyof CallConfig
