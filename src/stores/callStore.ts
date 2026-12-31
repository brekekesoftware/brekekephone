import { debounce, isEmpty } from 'lodash'
import { action, computed, observable, reaction, runInAction } from 'mobx'
import moment from 'moment'
import { AppState } from 'react-native'
import RNCallKeep, { CONSTANTS } from 'react-native-callkeep'
import IncallManager from 'react-native-incall-manager'
import { v4 as newUuid } from 'uuid'

import { mdiPhone } from '#/assets/icons'
import type { MakeCallFn, PbxPhoneappliContact, Session } from '#/brekekejs'
import { defaultTimeout, isAndroid, isIos, isWeb } from '#/config'
import { embedApi } from '#/embed/embedApi'
import { isEmbed } from '#/embed/polyfill'
import type { Account } from '#/stores/accountStore'
import { addCallHistory } from '#/stores/addCallHistory'
import type { ConnectionState } from '#/stores/authStore'
import { Call } from '#/stores/Call'
import type { CancelRecentPn } from '#/stores/cancelRecentPn'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnAppState } from '#/stores/RnAppState'
import { RnPicker } from '#/stores/RnPicker'
import { RnStacker } from '#/stores/RnStacker'
import { shouldRetryCallOn407 } from '#/stores/sipKey'
import { timerStore } from '#/stores/timerStore'
import { arrToMap } from '#/utils/arrToMap'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import type { TEvent } from '#/utils/callkeep'
import { callKeepMatches } from '#/utils/callkeepMatch'
import { checkMutedRemoteUser } from '#/utils/checkMutedRemoteUser'
import { markPnEnded } from '#/utils/endedPn'
import { isPnExpired } from '#/utils/expiredPn'
import { jsonSafe } from '#/utils/jsonSafe'
import { isMFASupported } from '#/utils/mfaUtils'
import { encodeParkNumber, escapeDialNumber } from '#/utils/parkNumber'
import { permForCall } from '#/utils/permissions'
import type { ParsedPn } from '#/utils/PushNotification-parse'
import { shouldUseResourceLine } from '#/utils/resourceLine'
import { speakerOffOnAnswer } from '#/utils/speakerOffOnAnswer'
import { buildUcUrl } from '#/utils/ucUrl'
import { waitTimeout } from '#/utils/waitTimeout'
import {
  webCloseNotification,
  webShowNotification,
} from '#/utils/webShowNotification'

export class CallStore {
  @observable accessor inPageCallManage:
    | {
        isFromCallBar?: boolean
      }
    | undefined = undefined

  private recentCallActivityAt = 0

  private getCallKeep = (
    uuid: string,
    o?: {
      includingOutgoing?: boolean
      includingAnswered?: boolean
      includingRejected?: boolean
    },
  ) => {
    const pnId = this.getPnIdFromUuid(uuid)
    const ended = !!this.endedCallKeepUuids[uuid]
    return this.calls.find(c => callKeepMatches(c, uuid, pnId, ended, o))
  }
  // uuids ended by endAllCalls: the end events of these are not the user's
  private endingAllUuids: { [uuid: string]: true } = {}
  // uuids ended by endCallKeep: their callkeepMap entry (and pn id) is gone
  private endedCallKeepUuids: { [uuid: string]: true } = {}

  // to check and reconnect pbx
  bgAt = 0
  fgAt = 0

  @action onCallKeepDidDisplayIncomingCall = async (
    uuid: string,
    n?: ParsedPn,
  ) => {
    // must stay first: this registers the uuid<->pnId mapping in callkeepMap, which is what
    // upsertCall uses to replay an Answer pressed before the INVITE arrives. anything above
    // it that throws loses the mapping and the call rings out unanswered
    this.setAutoEndCallKeepTimer(uuid, n)
    ctx.pbx.ping()
    if (!uuid || !n) {
      return
    }
    // fix bug ios turn off pn on the server side side
    let c = this.calls.find(_ => _.bugIosOffPnServer && _.pnId === n.id)
    if (c) {
      if (c.callkeepUuid !== uuid) {
        const del = c.callkeepUuid
        delete this.callkeepMap[del]
        delete this.callkeepActionMap[del]
        delete this.calleeRejectedMap[del]
        if (del) {
          RNCallKeep.endCall(del)
        }
        c.callkeepUuid = uuid
        c.bugIosOffPnServer = false
        if (c.answered) {
          RNCallKeep.answerIncomingCall(uuid)
        }
      }
    } else {
      c = this.getCallKeep(
        uuid,
        isAndroid ? { includingAnswered: true } : undefined,
      )
    }
    if (n.sipPn.autoAnswer && c) {
      // history: this block previously called RNCallKeep.backToForeground()
      // (b8d0c141, Jan 2023 - "Try improve auto answer case android press
      // home btn") to wake the JS thread on Android when the app was
      // backgrounded, so JS could schedule answerIncomingCall. removed
      // because:
      //   - android: autoAnswer is now fully handled in native
      //     IncomingCallActivity.onCreate -> handleClickAnswerCall (no JS
      //     needed). the redundant call only brings MainActivity briefly
      //     to front and races with PageCustomPageView render in 2.17.x,
      //     contributing to the "app reopens" symptom on 3pcc paging.
      //   - ios: react-native-callkeep's ios JS layer returns early
      //     before the native call (no-op), so removal is behavior-safe.
      //     ios still relies on CallKit + the 2s deferred answer below
      //     for kill-app slow-tap audio routing.
      if (isIos) {
        c.isAutoAnswer = true
        BackgroundTimer.setTimeout(() => {
          if (c.callkeepUuid) {
            RNCallKeep.answerIncomingCall(c.callkeepUuid)
          }
        }, 2000)
      }
    }
    ctx.sip.checkAndRemovePnTokenViaSip(n)
    // find the current incoming call which is not callkeep
    // assign the data and config
    if (c) {
      c.callkeepUuid = uuid
      BrekekeUtils.setCallConfig(uuid, jsonSafe(c.callConfig))
      this.syncCallerName(c)
    }
    // check if call is rejected already
    const rejected = this.isCallRejected({
      callkeepUuid: uuid,
      pnId: n.id,
    })
    // check if call is expired already
    const d = await ctx.account.findDataByPn(n)
    const now = Date.now()
    const expired = isPnExpired(n.time, d?.pnExpires, now)
    console.log(
      `SIP PN debug: onCallKeepDidDisplayIncomingCall uuid=${uuid} pnId=${n.id} sessionId=${c?.id} rejected=${rejected} now=${now} n.time=${n.time} pnExpires=${d?.pnExpires} expired=${expired}`,
    )
    if (rejected || expired) {
      this.endCallKeep(uuid, { byApp: !rejected })
      return
    }
    // BUG-1262: only one account can hold a sip connection, so signInByNotification
    // refuses to switch account while a call is alive. the callkeep ui is driven by
    // the pn payload and would still be displayed, but answering it finds no session:
    // it only holds the ongoing call and then dies on the callkeep timeout. reject it
    // right away so the caller is not left ringing into nothing.
    const pnAcc = await ctx.account.findByPn(n)
    if (
      ctx.auth.signedInId &&
      pnAcc &&
      pnAcc.id !== ctx.auth.signedInId &&
      // same predicate as the gate in signInByNotification: a narrower one here would
      // display this call and let the sign in refuse it, leaving the caller ringing
      // into nothing. ignore this call, it is already in callkeepMap by now
      this.hasAnyCall({ callkeepUuid: uuid, pnId: n.id })
    ) {
      console.log(
        `SIP PN debug: reject pn of another account during ongoing call pnId=${n.id}`,
      )
      await this.showCannotSwitchAccountDuringCall({
        excludeUuid: uuid,
        acc: pnAcc,
      })
      this.endCallKeep(uuid)
      return
    }
    // BUG-1257 / BUG-1254: on iOS an incoming call is delivered via CallKit, not the
    // FCM parse path, so neither queueIncomingCustomPageEvent site (onCallUpsert or
    // PushNotification-parse) fires when the call is missed before the SIP INVITE
    // reaches JS - the incoming=open custom pages then never load. Queue the durable
    // event here too, keyed by pnId to dedupe with the onCallUpsert queue. Resolve
    // the account from the PN because signInByNotification (which sets signedInId)
    // runs after this handler.
    if (isIos && n.id && pnAcc) {
      ctx.auth.queueIncomingCustomPageEvent(n.id, pnAcc.id)
    }
    // auto reconnect if no activity
    // this logic is about the case connection has dropped silently
    // so even if sipState is `success` but the connection has dropped
    // we just drop the connection no matter if it is alive or not
    // then construct a new connection to receive the call as quickly as possible
    const count = ctx.sip.phone?.getSessionCount()
    if (count) {
      return
    }
    if (
      ctx.auth.sipState !== 'connecting' &&
      now - this.recentCallActivityAt > 3000
    ) {
      console.log('SIP PN debug: reconnect sip on new notification')
      ctx.auth.sipState = 'stopped'
      ctx.sip.destroyWebRTC()
      ctx.authSIP.auth()
    }
    if (ctx.auth.pbxState !== 'connecting') {
      const fg = AppState.currentState === 'active'
      const fgDiff = now - this.fgAt
      const bgDiff = now - this.bgAt
      console.log(
        `PBX PN debug: try reconnect pbx on new notification fg=${fg} diff=${fg ? fgDiff : bgDiff}`,
      )
      // if it has just waken up less than 1s, or been bg more than 10s, then reconnect pbx
      if ((fg && fgDiff < 1000) || (!fg && bgDiff > 10000)) {
        ctx.auth.pbxState = 'stopped'
        ctx.authPBX.dispose()
        ctx.authPBX.auth()
      }
    }
  }
  @action onCallKeepAnswerCall = (uuid: string) => {
    this.setCallKeepAction({ callkeepUuid: uuid }, 'answerCall')
    const c = this.getCallKeep(uuid)
    console.log(`SIP PN debug: onCallKeepAnswerCall found: ${!!c}`)
    if (c && !c.callkeepAlreadyAnswered) {
      c.callkeepAlreadyAnswered = true
      c.answer()
      return
    }
    // Auto-answer call (answer-after=0) may have been answered before user tapped
    // CallKit (kill app + wait >2s). setCurrentCallActive was called from background
    // but iOS requires it in the CallKit tap context for proper audio routing.
    const autoAnswered = this.getCallKeep(uuid, { includingAnswered: true })
    if (autoAnswered?.isAutoAnswer && autoAnswered.callkeepUuid) {
      RNCallKeep.setCurrentCallActive(autoAnswered.callkeepUuid)
    }
  }
  // a system hang up while makeCall is still getting the media: its session is
  // not here yet
  private hungUpDialAt = 0
  @action onCallKeepEndCall = (uuid: string) => {
    if (uuid && uuid === this.callkeepUuidPending) {
      this.hungUpDialAt = Date.now()
    }
    this.setCallKeepAction({ callkeepUuid: uuid }, 'rejectCall')
    const c = this.getCallKeep(uuid, {
      includingAnswered: true,
      includingRejected: isAndroid,
      includingOutgoing: isIos,
    })
    console.log(`SIP PN debug: onCallKeepEndCall found: ${!!c}`)
    // an end the app made comes back here too: only the user's own one is sure
    if (!this.endedCallKeepUuids[uuid] && !this.endingAllUuids[uuid]) {
      markPnEnded(
        {
          pn: this.callkeepMap[uuid]?.incomingPnData,
          pnId: c?.incoming ? c.pnId : undefined,
          account: ctx.auth.getCurrentAccount(),
        },
        true,
      )
    }
    if (c) {
      c.callkeepAlreadyRejected = true
      c.hangupWithUnhold()
    }
    this.endCallKeep(uuid)
  }

  @observable accessor calls: Call[] = []

  setCurrentCallId = (id: string) => {
    this.displayingCallId = id
    this.ongoingCallId = id
    this.updateBackgroundCalls()
  }
  @observable accessor ongoingCallId: string = ''
  @observable accessor displayingCallId = ''
  prevDisplayingCallId = ''
  // Set when didActivateAudioSession fires before any SIP call exists (kill app +
  // quick answer). Consumed by upsertCall to correctly set isAudioActive on the call.
  pendingAudioActivated = false

  getOngoingCall = () => {
    this.updateCurrentCallDebounce()
    const oc = this.calls.find(c => c.id === this.ongoingCallId)
    // TODO:
    // should not modify state in getter
    // this will throw an error in mobx-react
    // currently we forked mobx-react to temporary get over this error
    // in the future we need to rewrite and refactor the whole stores/actions
    if (oc) {
      if (!oc.answered && (!oc.partyImageUrl || !oc.partyImageUrl?.length)) {
        oc.partyImageUrl = this.ucPhotoOf(oc)
        // the UC photo is the design's round face (6rem), not a big square
        oc.partyImageSize = ''
      }
      if (oc.answered && (!oc.talkingImageUrl || !oc.talkingImageUrl.length)) {
        oc.talkingImageUrl = this.ucPhotoOf(oc)
      }
    }
    return oc
  }

  @action updateCallAvatar = (n: ParsedPn) => {
    let c: Call | undefined = undefined
    if (n.callkeepUuid) {
      c = this.calls.find(_ => _.callkeepUuid === n.callkeepUuid)
    }
    if (!c && n.id) {
      c = this.calls.find(_ => _.pnId === n.id)
    }
    if (!c) {
      c = this.getOngoingCall()
    }
    if (!c) {
      return
    }
    c.partyImageUrl = n.image
    c.partyImageSize = n.image_size || 'small'
  }

  // the caller's UC photo url ('' with UC off): the face when the PBX picture is a web page
  // a call we place has no PBX tenant until the 180/200 (iPhone: no
  // face until answered, then it pushed the name down): the number we dialled
  // is in our own tenant
  ucPhotoOf = (c: {
    pbxTenant: string
    partyNumber: string
    incoming?: boolean
  }) => {
    const ca = ctx.auth.getCurrentAccount()
    if (!ca?.ucEnabled) {
      return ''
    }
    const own = ca.pbxTenant && ca.pbxTenant !== '-' ? ca.pbxTenant : ''
    const tenant = c.pbxTenant || (c.incoming === false ? own : '')
    return this.getOriginalUserImageUrl(tenant, c.partyNumber)
  }

  getOriginalUserImageUrl = (tenant: string, name: string): string => {
    if (!tenant || !name) {
      return ''
    }
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return ''
    }
    const { baseUrl, path } = buildUcUrl({
      ucHost: ctx.auth.pbxConfig?.['webphone.uc.host'],
      ucApp: ctx.auth.pbxConfig?.['webphone.uc.app'],
      pbxHostname: ca.pbxHostname,
      pbxPort: ca.pbxPort,
    })
    return `${baseUrl}/${path}/image?ACTION=DOWNLOAD&tenant=${tenant}&user=${name}&SIZE=ORIGINAL`
  }

  // board incoming-name-loading: the push may come without the caller name; once the js call
  // knows it, the system ring screen (CallKit on ios, the ring page on android) shows it, for
  // every call (before: only passed-on calls, so the name could stay 'Loading...')
  private syncCallerName = (c?: Call) => {
    const uuid = c?.callkeepUuid
    if (!c || !uuid || isWeb) {
      return
    }
    const name = c.getDisplayName()
    const named = !!name && name !== c.id
    // board incoming-full: the line of an incoming call, by name else number, as the ring banner
    const lineValue = c.line?.split('/')[0].trim()
    const line =
      (isAndroid &&
        c.incoming &&
        lineValue &&
        (ctx.auth.resourceLines?.find(l => l.value === lineValue)?.key ||
          lineValue)) ||
      ''
    if (!named && !line) {
      return
    }
    const number = c.partyNumber || ''
    const sent = `${name}\n${number}\n${c.passedBy}\n${line}`
    if (c.sentCallerName === sent) {
      return
    }
    c.sentCallerName = sent
    // ios: only a real name, so a name the push gave is not replaced by the bare number
    if (named && ((isIos && name !== number) || c.passedBy)) {
      RNCallKeep.updateDisplay(uuid, name, number || name)
    }
    if (isAndroid) {
      BrekekeUtils.setLine(uuid, line)
      if (named) {
        BrekekeUtils.setCallerName(uuid, name, number)
      }
      // board incoming-passed: the native ring page says who passed it on
      if (c.passedBy) {
        BrekekeUtils.setPassedBy(uuid, c.passedBy)
      }
    }
  }

  // the pbx settings with the line names can arrive after the call: send the ring page again
  syncRingingCallers = () =>
    this.calls
      .filter(c => c.incoming && !c.answered)
      .forEach(c => this.syncCallerName(c))

  private incallManagerStarted = false
  onCallUpsert: CallStore['upsertCall'] = async c => {
    this.upsertCall(c)
    this.syncCallerName(this.calls.find(_ => _.id === c.id))
    if (
      isAndroid &&
      !this.incallManagerStarted &&
      this.calls.find(_ => _.answered || !_.incoming)
    ) {
      this.incallManagerStarted = true
      IncallManager.start()
    }
  }

  updatePhoneAppliAvatar = (c: Call, res: PbxPhoneappliContact | undefined) => {
    if (!c || !res) {
      return
    }

    const partyImageUrl = res?.image_url || c.partyImageUrl
    const talkingImageUrl = res?.image_url || c.talkingImageUrl
    const partyName = res?.display_name || c.partyName
    const partyImageSize = res?.image_url ? 'large' : c.partyImageSize

    // this method is called after an async operator and the call might be ended
    const stillExist = this.calls.some(
      _ => _.callkeepUuid === c.callkeepUuid || _.id === c.id,
    )
    if (!stillExist) {
      return
    }

    Object.assign(c, {
      partyImageUrl,
      talkingImageUrl,
      partyName,
      partyImageSize,
      phoneappliAvatar: res?.image_url,
      phoneappliUsername: res?.display_name,
    })
    BrekekeUtils.setTalkingAvatar(
      c.callkeepUuid,
      c.talkingImageUrl,
      c.partyImageSize === 'large',
      c.urlInfo,
      ctx.auth.getCurrentAccount()?.pbxUsername ?? '',
    )
  }
  @action private upsertCall = async (
    // partial
    p: Pick<Call, 'id'> &
      Partial<Omit<Call, 'id'>> & {
        remoteVideoStreamObject?: MediaStream | null
        remoteWithVideo?: boolean
      },
  ) => {
    this.updateCurrentCallDebounce()
    const now = Date.now()
    this.recentCallActivityAt = now
    //
    // existing
    const e = this.calls.find(c => c.id === p.id)
    if (e) {
      if (p.callConfig) {
        // merge new config with current config instead of replacing
        Object.assign(e.callConfig, p.callConfig)
      }
      delete p.callConfig
      if (e.callkeepUuid) {
        BrekekeUtils.setCallConfig(e.callkeepUuid, jsonSafe(e.callConfig))
      }
      if (p.rawSession && e.rawSession) {
        Object.assign(e.rawSession, p.rawSession)
        delete p.rawSession
      }

      if (e.incoming && e.callkeepUuid) {
        if (
          p.localStreamObject &&
          p.localStreamObject !== e.localStreamObject
        ) {
          BrekekeUtils.setLocalStream(
            e.callkeepUuid,
            p.localStreamObject.toURL(),
          )
        }
        if (p.videoSessionId) {
          if (p.remoteVideoStreamObject) {
            BrekekeUtils.addStreamToView(e.callkeepUuid, {
              vId: p.videoSessionId,
              streamUrl: p.remoteVideoStreamObject.toURL(),
            })
          } else {
            BrekekeUtils.removeStreamFromView(e.callkeepUuid, p.videoSessionId)
          }
        }
      }

      // tied to sessionStatus transition, not to `e.answered` transition,
      // because `c.answer()` may set e.answered=true before 'connected' arrives
      if (
        speakerOffOnAnswer({
          isAndroid,
          call: e,
          update: p,
          speakerOn: this.isLoudSpeakerEnabled,
          otherAnswered: this.calls.some(c => c.id !== e.id && c.answered),
        })
      ) {
        this.isLoudSpeakerEnabled = false
        RNCallKeep.toggleAudioRouteSpeaker(e.callkeepUuid, false)
        BrekekeUtils.setSpeakerStatus(false)
        e.speakerOffPending = true
      }
      if (e.sessionStatus !== 'connected' && p.sessionStatus === 'connected') {
        BrekekeUtils.onCallConnected(e.callkeepUuid)
      }
      if (!e.answered && p.answered) {
        e.answerCallKeep()
        p.answeredAt = now
        this.prevDisplayingCallId = e.id
        BrekekeUtils.setSpeakerStatus(this.isLoudSpeakerEnabled)

        // auto mute video if the call is answered and local video is not enabled or incoming call
        if (
          !e.answerVideoEnabled &&
          (!e.localVideoEnabled || (e.localVideoEnabled && e.incoming))
        ) {
          e.mutedVideo = true
          ctx.sip.setMutedVideo(true, e.id)
        }

        // C7: plain web always closes it, else it repeats every 15 s
        if (
          !isEmbed ||
          embedApi._notificationOptions?.closeNotificationOnCallAnswer
        ) {
          webCloseNotification({ type: 'call', id: e.id })
        }
      }
      // handle logic set hold when user don't answer the call on PN incoming with auto answer function on iOS #975
      if (p.remoteUserOptionsTable?.[e.partyNumber]?.exInfo === 'answered') {
        e.partyAnswered = true
      }
      if (
        isIos &&
        e.isAutoAnswer &&
        !e.isAudioActive &&
        e.partyAnswered &&
        AppState.currentState !== 'active'
      ) {
        e.setHoldWithoutCallKeep(true)
      }

      // auto enable local video if the call is answered and remote video is enabled
      // but local video is not enabled
      if (
        e.answered &&
        ((!e.remoteVideoEnabled && p.remoteVideoEnabled) ||
          e.answerVideoEnabled) &&
        !e.localVideoEnabled
      ) {
        ctx.sip.enableLocalVideo(e.id)
      }

      Object.assign(e, p, {
        withSDPControls: e.withSDPControls || p.withSDP,
      })
      if (e.localVideoEnabled || e.remoteVideoEnabled) {
        e.hadVideo = true
      }

      // hold ends the video client session and brekekejs stashes the same
      // MediaStream to reuse on unhold, so a track disabled while the app was
      // hidden stays disabled forever unless it is reapplied on the new stream
      if (isAndroid && p.localStreamObject) {
        this.applyLocalVideoCapturing(e)
      }

      // handle always show Avatar and Username when phoneappli enabled with outgoing call
      if (ctx.auth.phoneappliEnabled() && !e.incoming) {
        Object.assign(e, {
          partyImageUrl: e.phoneappliAvatar || p.partyImageUrl,
          talkingImageUrl: e.phoneappliAvatar || p.talkingImageUrl,
          partyName: e.phoneappliUsername || p.partyName,
          partyImageSize: e.phoneappliAvatar ? 'large' : p.partyImageSize,
        })
      }

      if (e.talkingImageUrl && e.talkingImageUrl.length > 0) {
        BrekekeUtils.setTalkingAvatar(
          e.callkeepUuid,
          e.talkingImageUrl,
          e.partyImageSize === 'large',
          e.urlInfo,
          ctx.auth.getCurrentAccount()?.pbxUsername ?? '',
        )
      }

      if (
        e.incoming &&
        e.callkeepUuid &&
        typeof e.localVideoEnabled === 'boolean'
      ) {
        BrekekeUtils.setIsVideoCall(
          e.callkeepUuid,
          e.localVideoEnabled,
          e.mutedVideo,
        )
      }

      if (e.incoming && e.callkeepUuid) {
        const options = Object.entries(e.remoteUserOptionsTable).map(
          ([key, v]) => {
            const itemExisted = e.videoClientSessionTable.find(
              item => item.user === key,
            )
            if (itemExisted) {
              return {
                vId: itemExisted.vId,
                enableVideo: checkMutedRemoteUser(v.muted),
              }
            }
            return {
              vId: '',
              enableVideo: false,
            }
          },
        )
        BrekekeUtils.setOptionsRemoteStream(e.callkeepUuid, options)
      }
      BrekekeUtils.setShouldSkipPlayRingtone(this.hasActiveCall())
      return
    }

    // bug call update event come after terminated, due to this async function
    if (this.callTerminated[p.id]) {
      return
    }

    if (
      !isWeb &&
      p.incoming === false &&
      !this.callkeepUuidPending &&
      now - this.hungUpDialAt < 5000
    ) {
      this.hungUpDialAt = 0
      this.callTerminated[p.id] = true
      ctx.sip.hangupSession(p.id)
      return
    }

    //
    // construct a new call
    const c = new Call(this)
    Object.assign(c, p)
    if (c.localVideoEnabled || c.remoteVideoEnabled) {
      c.hadVideo = true
    }
    if (c.incoming && !c.answered) {
      ctx.auth.queueIncomingCustomPageEvent(c.pnId || c.id, ctx.auth.signedInId)
    }
    // clear start call interval timer when the outgoing call is created
    // the interval would have made it current: do that here, as on mobile
    const startedHere = isWeb && !c.incoming && !!this.startCallIntervalId
    if (isWeb && !c.incoming) {
      this.clearStartCallIntervalTimer()
    }
    // get Avatar and Username of phoneappli
    const ca = ctx.auth.getCurrentAccount()
    if (ctx.auth.phoneappliEnabled() && !c.incoming && ca) {
      const { pbxTenant, pbxUsername } = ca
      ctx.pbx
        .getPhoneappliContact(pbxTenant, pbxUsername, c.partyNumber)
        .then(res => {
          this.updatePhoneAppliAvatar(c, res)
        })
    }

    this.calls = [c, ...this.calls]
    // the redialed call is here: on web its watch timer was cleared above
    if (!c.incoming) {
      this.isRetryingCall = false
      this.droppedCall = undefined
    }
    this.displayingCallId = c.id // do not set ongoing call
    // web: the startCall timer that makes a new outgoing call current was cleared above, so set it here (#656)
    if (startedHere) {
      this.setCurrentCallId(c.id)
    }
    // update java and embed api
    BrekekeUtils.setJsCallsSize(this.calls.length)
    // emit to embed api
    c.startEmitEmbed()
    // desktop notification
    if (isWeb && c.incoming && !c.answered) {
      const name = await c.getDisplayNameAsync()
      webShowNotification({
        type: 'call',
        id: c.id,
        body: c.remoteVideoEnabled ? intl`Video call` : intl`Voice call`,
        tag: name,
        title: name,
      })
    }

    if (!c.incoming && !c.callkeepUuid && this.callkeepUuidPending) {
      c.callkeepUuid = this.callkeepUuidPending
      this.callkeepUuidPending = ''
    }

    const displayCall = async () => {
      const uuid = newUuid().toUpperCase()
      c.callkeepUuid = uuid
      const op = {
        ios: {
          ringtone: await BrekekeUtils.validateRingtone(
            p.ringtoneFromSip ?? '',
            ca?.pbxUsername ?? '',
            ca?.pbxTenant ?? '',
            ca?.pbxHostname ?? '',
            ca?.pbxPort ?? '',
          ),
          pnid: c.pnId,
        },
      }
      const displayName = await c.getDisplayNameAsync()
      // abort if onCallKeepDidDisplayIncomingCall already swapped uuid during await
      if (c.callkeepUuid !== uuid) {
        return
      }
      // push off: no push prepares the android native call screen, do it here
      if (isAndroid) {
        const owner = await BrekekeUtils.prepareIncomingCallNoPush(
          uuid,
          JSON.stringify({
            callkeepUuid: uuid,
            callkeepAt: moment().format('HH:mm:ss.SSS'),
            displayname: displayName,
            from: c.partyNumber,
            image: c.partyImageUrl,
            image_size: c.partyImageSize,
            ringtone: p.ringtoneFromSip ?? '',
            to: ca?.pbxUsername,
            tenant: ca?.pbxTenant,
            host: ca?.pbxHostname,
            pbxPort: ca?.pbxPort,
            'pn-id': c.pnId,
            autoAnswer: c.isAutoAnswer ? 'true' : undefined,
          }),
        )
        // the call may have ended during the awaits
        if (this.callTerminated[c.id]) {
          this.endCallKeep(owner)
          BrekekeUtils.closeIncomingCall(uuid)
          return
        }
        // a push already shows the screen of this call
        if (owner !== uuid) {
          c.callkeepUuid = owner
          return
        }
      }
      RNCallKeep.displayIncomingCall(
        uuid,
        c.partyNumber,
        displayName,
        'generic',
        undefined,
        op,
      )
    }

    const trySetCallkeepUuid = async () => {
      if (isWeb || !c.incoming || c.callkeepUuid) {
        return
      }

      // check the pn first: a pn for this call may have created a callkeep call natively even
      // while push is off in local state (toggle just turned off, server removal still in
      // flight). displayCall below would then mint a 2nd uuid, and the native incoming call ui
      // of the 1st one stays on screen while js answers the invisible one
      const uuidFromPN = c.pnId ? this.getUuidFromPnId(c.pnId) : undefined
      if (uuidFromPN) {
        c.callkeepUuid = uuidFromPN
        return
      }

      if (!ca?.pushNotificationEnabled) {
        await displayCall()
        return
      }

      if (isIos) {
        // set flag BEFORE await so onCallKeepDidDisplayIncomingCall can reconcile
        // during validateRingtone/getDisplayNameAsync window
        c.bugIosOffPnServer = true
        await displayCall()
        return
      }
    }

    // fix bug ios turn off pn on the server side side
    await trySetCallkeepUuid()

    // get and check callkeep if pending incoming call
    if (isWeb || !c.incoming || c.answered) {
      return
    }
    c.callkeepUuid = c.callkeepUuid || this.getUuidFromPnId(c.pnId) || ''

    if (
      c.callkeepUuid &&
      !this.calls.some(i => i.callkeepUuid !== c.callkeepUuid)
    ) {
      c.isAutoAnswer =
        c.isAutoAnswer || this.getAutoAnswerFromPnId(c.pnId) || false
      // If didActivateAudioSession already fired before this call existed (kill app +
      // quick answer), set isAudioActive now so the auto-hold guard works correctly.
      if (c.isAutoAnswer && this.pendingAudioActivated) {
        c.isAudioActive = true
        this.pendingAudioActivated = false
      }
    }

    const callkeepAction = this.getCallKeepAction(c)
    console.log(
      `PN ID debug: upsertCall pnId=${c.pnId} callkeepUuid=${c.callkeepUuid} callkeepAction=${callkeepAction}`,
    )
    if (callkeepAction === 'answerCall') {
      c.callkeepAlreadyAnswered = true
      c.answer()
      console.log('SIP PN debug: answer by recentPnAction')
    } else if (callkeepAction === 'rejectCall') {
      c.callkeepAlreadyRejected = true
      if (this.appEndedPnIds[c.pnId]) {
        c.hangup()
      } else {
        c.hangupWithUnhold()
      }
      console.log('SIP PN debug: reject by recentPnAction')
    }
  }

  callTerminated: { [sessionId: string]: true } = {}
  @action onCallRemove = async (rawSession: Session) => {
    if (!isEmbed || embedApi._notificationOptions?.closeNotificationOnCallEnd) {
      // a dropped call may share its id with a live one
      if (this.calls.filter(_ => _.id === rawSession.sessionId).length < 2) {
        webCloseNotification({ type: 'call', id: rawSession.sessionId })
      }
    }

    this.callTerminated[rawSession.sessionId] = true

    this.updateCurrentCallDebounce()
    this.recentCallActivityAt = Date.now()
    const c = this.calls.find(_ => _.id === rawSession.sessionId)
    if (!c) {
      return
    }

    c.cancelPendingRequest()

    if (c.rawSession) {
      Object.assign(c.rawSession, rawSession)
    } else {
      c.rawSession = rawSession
    }
    // 407: the PBX dropped the SIP key; one retry with a new key and the same call screen
    const ld = this.lastDial
    if (
      ld &&
      shouldRetryCallOn407({
        statusCode: c.rawSession?.incomingMessage?.status_code,
        incoming: c.incoming,
        answered: c.answered,
        retried: ld.retried,
        hangingUp: c.isAboutToHangup,
      }) &&
      (isWeb || c.callkeepUuid === ld.uuid)
    ) {
      console.log('SIP debug: INVITE 407, new sip key and one retry')
      ld.retried = true
      this.isRetryingCall = true
      // embed gets one call_end per session, the redial is a new one
      this.droppedCall = c
      this.calls = this.calls.filter(c0 => c0 !== c)
      BrekekeUtils.setJsCallsSize(this.calls.length)
      this.callkeepUuidPending = ld.uuid
      this.refreshCallkeepAt(ld.uuid)
      ctx.auth.sipPn = {}
      this.dialAndWatch(ld.number, ld.args, ld.uuid, true)
      // last: the host may sign out inside the handler, which must stop the redial
      c.finishEmitEmbed()
      return
    }
    // the dialed call ended without a retry: a later call must never redial its number
    if (ld && !c.incoming && (isWeb || c.callkeepUuid === ld.uuid)) {
      this.lastDial = undefined
    }
    // a sure end only: the PBX's BYE or CANCEL, or our hang up. Not a lost network:
    // the next push of a call lost that way must ring
    const method = c.rawSession?.incomingMessage?.method
    if (
      c.incoming &&
      c.pnId &&
      (method === 'BYE' || method === 'CANCEL' || c.isAboutToHangup)
    ) {
      const uuid = this.getUuidFromPnId(c.pnId)
      markPnEnded(
        {
          pn: uuid ? this.callkeepMap[uuid]?.incomingPnData : undefined,
          pnId: c.pnId,
          account: ctx.auth.getCurrentAccount(),
        },
        true,
      )
    }
    this.onSipUaCancel({ pnId: c.pnId })
    const uuidToEnd = c.callkeepUuid || this.getUuidFromPnId(c.pnId) || ''
    // safety: skip endCallKeep if uuid now belongs to another active call
    // (pnId collision after PBX restart, or callkeepUuid reassignment)
    if (
      uuidToEnd &&
      !this.calls.some(o => o.id !== c.id && o.callkeepUuid === uuidToEnd)
    ) {
      this.endCallKeep(uuidToEnd)
    }

    this.calls = this.calls.filter(c0 => c0 !== c)

    // set number of total calls in our custom java incoming call module
    BrekekeUtils.setJsCallsSize(this.calls.length)
    // when if this is a outgoing call, try to insert a call history to uc chat
    if (ctx.auth.ucState === 'success' && c.answeredAt && !c.incoming) {
      ctx.uc.sendCallResult(c.getDuration(), c.partyNumber)
    }
    // trigger deferred MFA if all calls have ended
    const pendingId = ctx.account.mfaPendingAfterCallsId
    if (isMFASupported() && !this.calls.length && pendingId) {
      ctx.account.setMFAPendingAfterCallsId('')
      const mfaCa = ctx.account.accounts.find(a => a.id === pendingId)
      if (mfaCa) {
        ctx.account.handleMFA(mfaCa)
      }
    }
    // reset loud speaker if there's no call left
    if (!isWeb && !this.calls.length) {
      this.isLoudSpeakerEnabled = false
      if (isIos) {
        IncallManager.setForceSpeakerphoneOn(false)
      }
    }
    // stop android incall manager if there's no call left
    if (isAndroid && this.incallManagerStarted && !this.calls.length) {
      this.incallManagerStarted = false
      IncallManager.stop()
      // reset audio mode to allow notification to play sound
      BrekekeUtils.setAudioMode(0)
    }

    await addCallHistory(c)
    c.callkeepUuid = ''
    c.callkeepAlreadyRejected = true
    if (isAndroid) {
      await this.playRingtoneIfNeeded(c)
    }

    // emit to embed api
    c.finishEmitEmbed()
  }

  playRingtoneIfNeeded = async (c: Call) => {
    const ac = this.hasActiveCall()
    BrekekeUtils.setShouldSkipPlayRingtone(ac)
    if (ac) {
      return
    }
    const ca = ctx.auth.getCurrentAccount()
    if (ca && (await BrekekeUtils.shouldPlayRingtone())) {
      BrekekeUtils.startRingtone(
        c.ringtoneFromSip,
        ca.pbxUsername,
        ca.pbxTenant,
        ca.pbxHostname,
        ca.pbxPort,
      )
    }
  }

  @computed get isAnyHoldLoading() {
    return this.calls.some(call => call.rqLoadings['hold'])
  }
  @action onSelectBackgroundCall = async (c: Immutable<Call>) => {
    this.setCurrentCallId(c.id)
    ctx.nav.backToPageCallManage()
    await waitTimeout()
    if (c.holding && !c.rqLoadings['hold']) {
      c.toggleHoldWithCheck()
    }
  }

  private startCallIntervalAt = 0
  private startCallIntervalId = 0
  clearStartCallIntervalTimer = () => {
    if (this.startCallIntervalId) {
      BackgroundTimer.clearInterval(this.startCallIntervalId)
      this.startCallIntervalId = 0
    }
  }
  private callkeepUuidPending = ''
  private lastDial?: {
    number: string
    args: Parameters<MakeCallFn> extends [string, ...infer R] ? R : never
    uuid: string
    retried: boolean
  }
  // true while a call that got a 407 is redialed with a new SIP key
  @observable accessor isRetryingCall = false
  @action setRetryingCall = (v: boolean) => {
    this.isRetryingCall = v
  }
  // a dial still waiting for SIP does nothing once this number moved on
  // the call the 407 took off the screen, until its redial brings a new one
  private droppedCall?: Call
  // the redial made no call: end the dropped one like any other (history, audio, MFA)
  @action private endDroppedCall = () => {
    const c = this.droppedCall
    this.droppedCall = undefined
    if (!c?.rawSession) {
      return
    }
    c.callkeepUuid = ''
    this.calls = [c, ...this.calls]
    this.onCallRemove(c.rawSession)
    // a new Phone reuses session ids
    delete this.callTerminated[c.id]
  }

  private dialSeq = 0
  @action stopDial = () => {
    const uuid = this.callkeepUuidPending
    this.dialSeq++
    this.clearStartCallIntervalTimer()
    this.lastDial = undefined
    this.callkeepUuidPending = ''
    this.isRetryingCall = false
    this.endDroppedCall()
    // no-op with no uuid: the system call of a stopped dial goes too
    this.endCallKeep(uuid)
  }
  @observable accessor isStartingCall = false
  startCall: MakeCallFn = async (number: string, ...args) => {
    if (this.isStartingCall) {
      console.log('[startCall] blocked double tap')
      return false
    }

    runInAction(() => {
      this.isStartingCall = true
    })

    try {
      return await this._startCallCore(number, ...args)
    } catch (err) {
      console.error('[startCall] unexpected error in core flow:', err)
      return false
    } finally {
      setTimeout(() => {
        runInAction(() => {
          this.isStartingCall = false
        })
      }, 500)
    }
  }

  private _startCallCore: MakeCallFn = async (number, ...args) => {
    // make sure sip is ready before make call
    if (ctx.auth.sipState !== 'success') {
      return false
    }
    // a sign-out during the waits below must not dial from another account
    const seq = this.dialSeq
    // read before the waits: a blocked second pickup tap deletes the map entry
    // a parked number such as -123 must reach the PBX as it was parked
    const target =
      number in this.parkPickupCallMap ? escapeDialNumber(number) : number
    if (!(await permForCall())) {
      return false
    }
    if (
      this.callkeepUuidPending ||
      this.isRetryingCall ||
      this.calls.filter(c => !c.incoming && !c.answered).length
    ) {
      RnAlert.error({
        message: intlDebug`There is already an outgoing call`,
      })
      return false
    }
    // check line resource
    if (
      ctx.auth.resourceLines.length > 0 &&
      !this.isLineExist(args[0], ctx.auth.resourceLines)
    ) {
      try {
        const pattern = ctx.auth.pbxConfig?.['webphone.resource-line.pattern']
        if (shouldUseResourceLine(pattern, number)) {
          const extraHeaders = await this.getExtraHeader(
            ctx.auth.resourceLines,
            args[0],
          )
          args[0] = { ...args[0], extraHeaders }
        }
      } catch (err) {
        console.error(err)
        return false
      }
    }
    if (seq !== this.dialSeq) {
      return false
    }
    // start call logic in RNCallKeep
    // adding this will help the outgoing call automatically hold on GSM call
    let uuid = ''
    if (!isWeb) {
      uuid = newUuid().toUpperCase()
      this.callkeepUuidPending = uuid
      if (isAndroid) {
        RNCallKeep.startCall(uuid, ctx.global.productName, number)
        BrekekeUtils.setShouldSkipPlayRingtone(true)
      } else {
        RNCallKeep.startCall(uuid, number, number, 'generic', false)
        // enable proximity monitoring for trigger proximity state to keep the call alive
        BrekekeUtils.setProximityMonitoring(true)
        // ios if sip call get response INVITE 18x quickly in 50ms - 130ms
        // add time out to make sure audio active (didDeactivateAudioSession)
        // before sip call established
        await waitTimeout(1000)
      }
      this.setAutoEndCallKeepTimer(uuid)
    }
    if (seq !== this.dialSeq || (uuid && uuid !== this.callkeepUuidPending)) {
      // no-op on web
      this.endCallKeep(uuid)
      return false
    }
    this.lastDial = { number: target, args, uuid, retried: false }
    return this.dialAndWatch(target, args, uuid, false)
  }

  // the key lives in the WebSocket URL, so a retry after a 407 reconnects SIP first
  private dialAndWatch = (
    number: string,
    args: Parameters<MakeCallFn> extends [string, ...infer R] ? R : never,
    uuid: string,
    reconnectFirst: boolean,
  ): boolean => {
    this.clearStartCallIntervalTimer()
    const seq = ++this.dialSeq
    const sipCreateSession = () => {
      // do not make call if the callkeep ended, or the dial was stopped
      if (seq !== this.dialSeq || (uuid && uuid !== this.callkeepUuidPending)) {
        return
      }
      ctx.sip.phone?.makeCall(number, ...args)
    }
    // reset sip connection state and navigate to the call manage screen
    ctx.auth.sipTotalFailure = 0
    if (!reconnectFirst) {
      ctx.nav.goToPageCallManage({ isOutgoingCall: true })
    }
    if (reconnectFirst) {
      this.refreshCallkeepAt(uuid)
      const prevIds0 = arrToMap(this.calls, 'id')
      runInAction(() => {
        this.setCurrentCallId('')
      })
      ctx.auth.reconnectAndWaitSip().then(() => {
        if (seq !== this.dialSeq) {
          return
        }
        this.refreshCallkeepAt(uuid)
        sipCreateSession()
        this.watchNewCall(uuid, prevIds0, true, sipCreateSession)
      })
      return true
    }
    // it can be reconnected, use type conversion here to fix ts error
    const sipState = ctx.auth.sipState as ConnectionState
    if (
      sipState === 'waiting' ||
      sipState === 'failure' ||
      sipState === 'stopped'
    ) {
      ctx.auth.reconnectAndWaitSip().then(sipCreateSession)
      return true
    }
    if (sipState === 'connecting') {
      ctx.auth.waitSip().then(sipCreateSession)
      return true
    }
    // in case of sip state is success
    // there could still cases that the sip is disconnected but state not updated yet
    // like putting the phone on background or changing the network
    let reconnectCalled = false
    try {
      sipCreateSession()
    } catch (err) {
      console.error(err)
      reconnectCalled = true
      ctx.auth.reconnectAndWaitSip().then(sipCreateSession)
    }
    this.watchNewCall(
      uuid,
      arrToMap(this.calls, 'id'),
      reconnectCalled,
      sipCreateSession,
    )
    return true
  }

  private refreshCallkeepAt = (uuid: string) => {
    if (uuid && this.callkeepMap[uuid]) {
      this.callkeepMap[uuid].at = Date.now()
    }
  }

  // leave the "Connecting..." page of a redial that made no call
  private backFromRedial = () => {
    if (ctx.auth.phoneappliEnabled()) {
      ctx.nav.backToPageCallKeypad()
    } else {
      ctx.nav.backToPageCallRecents()
    }
  }

  private watchNewCall = (
    uuid: string,
    prevIds: { [k: string]: unknown },
    reconnectCalled: boolean,
    sipCreateSession: () => void,
  ) => {
    // reset the currentCallId to display the new call
    // check for each 0.5s internval auto update currentCallId
    // the call will be emitted from sip, we need to use interval here to set it
    // also if after 3s there's no call in store, reconnect
    runInAction(() => {
      this.setCurrentCallId('')
    })
    this.clearStartCallIntervalTimer()
    this.startCallIntervalAt = Date.now()
    this.startCallIntervalId = BackgroundTimer.setInterval(
      action(() => {
        const curr = this.calls.find(c => !c.incoming && !prevIds[c.id])
        if (curr) {
          if (uuid) {
            curr.callkeepUuid = uuid
          }
          this.setCurrentCallId(curr.id)
          this.clearStartCallIntervalTimer()
          this.setRetryingCall(false)
          return
        }
        const diff = Date.now() - this.startCallIntervalAt
        // add a guard of 10s to clear the interval
        if (diff > 10000) {
          if (uuid) {
            this.callkeepUuidPending = ''
            this.endCallKeep(uuid)
          }
          this.clearStartCallIntervalTimer()
          if (this.isRetryingCall) {
            this.setRetryingCall(false)
            this.endDroppedCall()
            // the user may have left the call page with Back
            if (this.inPageCallManage) {
              this.backFromRedial()
            }
          }
          return
        }
        // also if after 3s there's no call in store, reconnect
        // it's likely a connection issue occurred
        if (!reconnectCalled && diff > 3000) {
          reconnectCalled = true
          ctx.auth.reconnectAndWaitSip().then(sipCreateSession)
          this.clearStartCallIntervalTimer()
        }
      }),
      500,
    )
    return true
  }
  startVideoCall = (number: string) => this.startCall(number, undefined, true)

  parkPickupCallMap: { [encoded: string]: string } = {} // encoded -> decoded
  startParkPickupCall = async (parkNumber: string) => {
    const encoded = encodeParkNumber(parkNumber)
    this.parkPickupCallMap[encoded] = parkNumber
    const result = await this.startCall(encoded)
    if (!result) {
      delete this.parkPickupCallMap[encoded]
    }
    return result
  }
  // call pickup (*<ext>): the call names the caller, not the dialled code;
  // same map as park pickup, cleared when the call ends (sip.ts)
  startPickupCall = async (ext: string, caller?: string) => {
    const code = `*${ext}`
    if (caller) {
      this.parkPickupCallMap[code] = caller
    }
    const result = await this.startCall(code)
    if (!result) {
      delete this.parkPickupCallMap[code]
    }
    return result
  }

  updateBackgroundCalls = () => {
    // auto hold background calls
    if (!this.ongoingCallId) {
      return
    }
    this.calls
      .filter(
        c =>
          c.id !== this.ongoingCallId &&
          c.answered &&
          !c.transferring &&
          !c.holding &&
          !c.isAboutToHangup,
      )
      .forEach(c => c.toggleHoldWithCheck())
  }
  private updateBackgroundCallsDebounce = debounce(
    this.updateBackgroundCalls,
    defaultTimeout,
    { maxWait: 1000 },
  )
  @action private updateCurrentCall = () => {
    const oc =
      this.calls.find(c => c.id === this.ongoingCallId) ||
      this.calls.find(c => c.answered && !c.holding && !c.isAboutToHangup) ||
      this.calls.find(c => c)
    this.setCurrentCallId(oc?.id || '')
    if (!this.ongoingCallId) {
      const [s0, ...stacks] = RnStacker.stacks
      if (stacks.some(s => s.name.startsWith('PageCall'))) {
        RnStacker.stacks = [s0]
      }
    }
    this.updateBackgroundCallsDebounce()
  }
  private updateCurrentCallDebounce = debounce(
    this.updateCurrentCall,
    defaultTimeout,
    {
      maxWait: 1000,
    },
  )

  // callkeep + pn data
  @observable accessor callkeepMap: {
    [uuid: string]: {
      uuid: string
      at: number
      incomingPnData?: ParsedPn
      hasAction?: boolean
    }
  } = {}
  private getUuidFromPnId = (pnId: string) =>
    Object.values(this.callkeepMap)
      .map(c => c.incomingPnData)
      .find(d => d?.id === pnId)?.callkeepUuid
  private getPnIdFromUuid = (uuid: string) =>
    this.callkeepMap[uuid]?.incomingPnData?.id
  private getSetUuidPnId = (c: TCallKeepIds) => {
    if (c.callkeepUuid && !c.pnId) {
      c.pnId = this.getPnIdFromUuid(c.callkeepUuid)
    }
    if (c.pnId && !c.callkeepUuid) {
      c.callkeepUuid = this.getUuidFromPnId(c.pnId)
    }
  }
  private getAutoAnswerFromPnId = (pnId: string) =>
    Object.values(this.callkeepMap)
      .map(c => c.incomingPnData)
      .find(d => d?.id === pnId)?.sipPn?.autoAnswer

  // logic to end call if timeout of 20s
  private autoEndCallKeepTimerId = 0
  private clearAutoEndCallKeepTimer = () => {
    if (isWeb || !this.autoEndCallKeepTimerId) {
      return
    }
    BackgroundTimer.clearInterval(this.autoEndCallKeepTimerId)
    this.autoEndCallKeepTimerId = 0
  }
  @action private setAutoEndCallKeepTimer = (
    uuid: string,
    incomingPnData?: ParsedPn,
  ) => {
    if (isWeb) {
      return
    }
    if (incomingPnData) {
      incomingPnData.callkeepUuid = uuid
      // push ids start again after a PBX restart, which drops the stored reject;
      // with one still waiting this is a repeat of the same push
      if (!this.callkeepActionMap[incomingPnData.id]) {
        delete this.appEndedPnIds[incomingPnData.id]
      }
    }
    delete this.endedCallKeepUuids[uuid]
    this.callkeepMap[uuid] = {
      uuid,
      at: Date.now(),
      incomingPnData,
    }
    this.clearAutoEndCallKeepTimer()
    this.autoEndCallKeepTimerId = BackgroundTimer.setInterval(() => {
      const n = Date.now()
      Object.values(this.callkeepMap).forEach(k => {
        if (n - k.at > 20000) {
          const c = this.calls.find(_ => _.callkeepUuid === k.uuid)
          if (!c) {
            this.endCallKeep(k.uuid, { byApp: true })
          }
        }
      })
      if (!Object.keys(this.callkeepMap).length) {
        this.clearAutoEndCallKeepTimer()
      }
    }, 500)
  }
  // a late INVITE of these gets a plain hang up (480), not 486 busy
  private appEndedPnIds: { [k: string]: boolean } = {}
  @action private endCallKeep = (
    uuid: string,
    {
      setAction = true,
      completedElseWhere,
      completedBy,
      byApp,
    }: {
      setAction?: boolean
      completedElseWhere?: boolean
      completedBy?: string
      // the app gave up, the user rejected nothing
      byApp?: boolean
    } = {},
  ) => {
    if (!uuid) {
      return
    }
    if (uuid === this.callkeepUuidPending) {
      this.callkeepUuidPending = ''
      // hang up from the system UI while the 407 redial waits: no call to end
      if (this.isRetryingCall) {
        this.stopDial()
        if (this.inPageCallManage) {
          this.backFromRedial()
        }
      }
    }
    console.log('PN callkeep debug: endCallKeep ' + uuid)
    if (setAction) {
      this.setCallKeepAction({ callkeepUuid: uuid }, 'rejectCall')
    }
    // disable proximity mode if no running call
    if (isIos && !this.calls.length) {
      BrekekeUtils.setProximityMonitoring(false)
    }
    const pnData = this.callkeepMap[uuid]?.incomingPnData
    if (byApp && pnData?.id) {
      this.appEndedPnIds[pnData.id] = true
    }
    if (
      pnData &&
      !this.calls.some(c => c.callkeepUuid === uuid || c.pnId === pnData.id) &&
      !completedElseWhere
    ) {
      addCallHistory(pnData, completedBy)
    }
    delete this.callkeepMap[uuid]
    this.endedCallKeepUuids[uuid] = true
    // an outgoing call that ended before its SIP session set skip=true:
    // clear it here too, or every later incoming call rings with no sound
    if (isAndroid) {
      BrekekeUtils.setShouldSkipPlayRingtone(
        this.hasActiveCall() || !!this.callkeepUuidPending,
      )
    }
    RNCallKeep.rejectCall(uuid)
    RNCallKeep.endCall(uuid)
    RNCallKeep.reportEndCallWithUUID(
      uuid,
      CONSTANTS.END_CALL_REASONS.REMOTE_ENDED,
    )
    BrekekeUtils.closeIncomingCall(uuid)
  }
  endCallKeepAllCalls = () => {
    if (!isWeb) {
      Object.keys(this.callkeepMap).forEach(uuid => {
        this.endingAllUuids[uuid] = true
      })
      this.calls.forEach(c => {
        if (c.callkeepUuid) {
          this.endingAllUuids[c.callkeepUuid] = true
        }
      })
      RNCallKeep.endAllCalls()
    }
    BrekekeUtils.closeAllIncomingCalls()
    this.onCallKeepAction()
  }
  @action onCallKeepAction = () => {
    this.calls
      .map(c => this.callkeepMap[c.callkeepUuid])
      .filter(c => c)
      .forEach(c => {
        c.hasAction = true
      })
  }

  // move from callkeep.ts to avoid circular dependencies
  // logic to show incoming call ui in case of already have a running call in RNCallKeep android
  private alreadyShowIncomingCallUi: { [k: string]: boolean } = {}
  showIncomingCallUi = (e: TEvent & { pnData: ParsedPn }) => {
    const uuid = e.callUUID.toUpperCase()
    if (this.alreadyShowIncomingCallUi[uuid]) {
      console.log('SIP PN debug: showIncomingCallUi: already show this uuid')
      return
    }
    this.alreadyShowIncomingCallUi[uuid] = true
    if (this.isCallRejected({ callkeepUuid: uuid, pnId: e.pnData.id })) {
      console.log(
        'SIP PN debug: showIncomingCallUi: call already rejected on js side',
      )
      this.endCallKeep(uuid)
      return
    }
    this.onCallKeepDidDisplayIncomingCall(uuid, e.pnData)
  }

  // actions map in case of call is not available at the time receive the action
  // this map wont be deleted if the callkeep end
  @observable accessor callkeepActionMap: {
    [uuidOrPnId: string]: TCallKeepAction
  } = {}
  private setCallKeepAction = (c: TCallKeepIds, a: TCallKeepAction) => {
    this.getSetUuidPnId(c)
    if (c.callkeepUuid) {
      this.callkeepActionMap[c.callkeepUuid] = a
    }
    if (c.pnId) {
      this.callkeepActionMap[c.pnId] = a
    }
    this.onCallKeepAction()
  }

  private getCallKeepAction = (c: TCallKeepIds) =>
    (c.callkeepUuid && this.callkeepActionMap[c.callkeepUuid]) ||
    (c.pnId && this.callkeepActionMap[c.pnId])
  isCallRejected = (c?: TCallKeepIds) =>
    c && this.getCallKeepAction(c) === 'rejectCall'

  calleeRejectedMap: {
    [uuidOrPnId: string]: boolean
  } = {}
  setCalleeRejected = (c: TCallKeepIds) => {
    this.getSetUuidPnId(c)
    if (c.callkeepUuid) {
      this.calleeRejectedMap[c.callkeepUuid] = true
    }
    if (c.pnId) {
      this.calleeRejectedMap[c.pnId] = true
    }
  }

  getCallInNotify = () =>
    // do not display our callbar if already show callkeep
    this.calls.find(_ => {
      const k = this.callkeepMap[_.callkeepUuid]
      return (
        _.incoming &&
        !_.answered &&
        (!k ||
          k.hasAction ||
          // trigger timerStore.now observer at last
          timerStore.now - _.createdAt > 1000)
      )
    })

  shouldRingInNotify = () => {
    // do not ring if has an ongoing answered call (#334, web too)
    if (this.calls.some(_ => _.answered)) {
      return false
    }
    if (isWeb) {
      return true
    }
    const ca = ctx.auth.getCurrentAccount()
    // do not ring if PN is turned on
    if (ca?.pushNotificationEnabled) {
      return false
    }
    // do not ring in ios even if PN is turned off
    // since we already show the call via RNCallKeep in js code
    if (isIos) {
      return false
    }
    // do not ring on background
    if (RnAppState.currentState !== 'active') {
      return false
    }
    return true
  }

  // the PBX's cancel list: the call is over, whether this phone saw it or not
  markCancelledPn = (n?: CancelRecentPn) => {
    if (!n?.pnId) {
      return
    }
    const uuid = this.getUuidFromPnId(n.pnId)
    const seen = !!uuid || this.calls.some(c => c.pnId === n.pnId)
    markPnEnded(
      {
        pn: uuid ? this.callkeepMap[uuid]?.incomingPnData : undefined,
        pnId: n.pnId,
        account: ctx.auth.getCurrentAccount(),
      },
      seen || !!n.completedElseWhere,
    )
  }

  // to be used in sip.phone._ua.on('newNotify')
  onSipUaCancel = (n?: CancelRecentPn) => {
    if (!n?.pnId) {
      return
    }
    const uuid = this.getUuidFromPnId(n.pnId)
    console.log(`SIP PN debug: cancel PN uuid=${uuid}`)
    this.setCallKeepAction({ pnId: n.pnId }, 'rejectCall')
    if (uuid) {
      this.endCallKeep(uuid, {
        completedElseWhere: n.completedElseWhere,
        completedBy: n.completedBy,
      })
    }
  }

  getExtraHeader = async (resourceLines, exh) => {
    const extraHeaders = exh?.extraHeaders || []
    const index = extraHeaders.findIndex(header =>
      header.startsWith('X-PBX-RPI:'),
    )
    const allowNoLine = resourceLines.some(l => l.value === '')
    // if it allows calling without a value `no-line`, then make a call without a line resource.
    if (allowNoLine && index !== -1) {
      extraHeaders.splice(index, 1)
      return extraHeaders
    }
    // show select line picker
    const selectedKey = await new Promise((resolve, reject) => {
      RnPicker.open({
        options: resourceLines.map(l => ({
          key: l.value,
          label: l.key,
          icon: mdiPhone,
        })),
        onSelect: (k: string) => {
          resolve(k)
        },
        onDismiss: () => {
          reject(null)
        },
      })
    })
    // for case choose "no-line"
    if (!selectedKey) {
      if (index !== -1) {
        extraHeaders.splice(index, 1)
      }
      return extraHeaders
    }
    if (index !== -1) {
      extraHeaders[index] = `X-PBX-RPI: ${selectedKey}`
    } else {
      extraHeaders.push(`X-PBX-RPI: ${selectedKey}`)
    }
    return extraHeaders
  }
  isLineExist = (options, resourceLines) => {
    if (!options || !options.extraHeaders || isEmpty(options.extraHeaders)) {
      return false
    }
    return options.extraHeaders.some(h => {
      const m = h.match(/^X-PBX-RPI:(.*)$/)
      if (m) {
        const v = m[1].trim()
        return resourceLines.some(l => l.value === v)
      }
      return false
    })
  }

  // the ongoing call foreground service keeps the process at foreground
  // importance, so android does NOT revoke the camera when the app is not
  // visible even without FOREGROUND_SERVICE_CAMERA. stop the capturer explicitly
  // to match ios, where no background camera mode exists. driven by the native
  // appVisibility event, see MainApplication.registerAppVisibilityCallbacks
  private isAppVisible = true
  setLocalVideoCapturing = (capturing: boolean) => {
    this.isAppVisible = capturing
    this.calls.forEach(this.applyLocalVideoCapturing)
  }
  private applyLocalVideoCapturing = (c: Call) => {
    const on = this.isAppVisible && c.getLocalVideoEnabled()
    c.localStreamObject?.getVideoTracks().forEach(t => (t.enabled = on))
  }

  constructor() {
    if (!isAndroid) {
      return
    }
    BrekekeUtils.setIsAppActive(AppState.currentState === 'active', false)
    // if it is locked right after blur 300ms
    //    we assume it was put in background because of lock
    // no need to remove listener since this is singleton without cleanup for now
    AppState.addEventListener('change', currentState => {
      BrekekeUtils.setIsAppActive(currentState === 'active', false)
      if (currentState === 'active') {
        return
      }
      BackgroundTimer.setTimeout(async () => {
        if (await BrekekeUtils.isLocked()) {
          BrekekeUtils.setIsAppActive(false, true)
        }
      }, defaultTimeout)
    })
  }

  @observable accessor parkNumbers: { [k: string]: number } = {}
  @action addParkNumber = (parkNumber: string) => {
    this.parkNumbers[parkNumber] = Date.now()
  }
  @action removeParkNumber = (parkNumber: string) => {
    delete this.parkNumbers[parkNumber]
    delete this.parkCallers[parkNumber]
  }
  // who this phone parked on each park number, so the parked card shows the caller
  @observable accessor parkCallers: { [k: string]: string } = {}
  @action setParkCaller = (parkNumber: string, name: string) => {
    this.parkCallers[parkNumber] = name
  }

  // some other fields
  @observable accessor isLoudSpeakerEnabled = false

  @action updateLoudSpeakerStatus = async () => {
    if (isIos && this.calls.some(c => c.answered || !c.incoming)) {
      this.isLoudSpeakerEnabled = await BrekekeUtils.isSpeakerOn()
    }
  }
  @action toggleLoudSpeaker = () => {
    if (isWeb) {
      return
    }
    this.isLoudSpeakerEnabled = !this.isLoudSpeakerEnabled
    if (isIos) {
      IncallManager.setForceSpeakerphoneOn(this.isLoudSpeakerEnabled)
      return
    }
    const uuid = this.getOngoingCall()?.callkeepUuid
    if (!uuid) {
      return
    }
    RNCallKeep.toggleAudioRouteSpeaker(uuid, this.isLoudSpeakerEnabled)
    BrekekeUtils.setSpeakerStatus(this.isLoudSpeakerEnabled)
  }
  @observable accessor newVoicemailCount = 0
  // false until the PBX gave a count (app start with the PBX down: the count is unknown, not 0)
  @observable accessor voicemailCountKnown = false
  @action setNewVoicemailCount = (n: number) => {
    this.newVoicemailCount = n
    this.voicemailCountKnown = true
  }
  // the count belongs to the signed in account: an answer which comes back for
  // another one, or after a sign out, is dropped
  setNewVoicemailCountOf = (accountId: string, n: number) => {
    if (accountId && accountId === ctx.auth.signedInId) {
      this.setNewVoicemailCount(n)
    }
  }
  @action clearVoicemailCount = () => {
    this.newVoicemailCount = 0
    this.voicemailCountKnown = false
  }
  // style in CallVideosUI to save the previous video position
  // NaN: not moved yet, CallVideosUI starts at the design spot (bottom right)
  @observable accessor videoPositionT = NaN
  @observable accessor videoPositionL = NaN
  // for embed api
  // to set ringtone in CallVoicesUI.web.tsx
  @observable accessor ringtone = ''
  @action setIncomingRingtone = (ringtone: string) => {
    this.ringtone = ringtone
  }

  // a call can exist on the native side only: on a cold start woken by a call pn,
  // callkeepMap is filled as soon as the pn is parsed while this.calls stays empty
  // until sip connects and the invite arrives.
  // ignore is the call a caller is asking on behalf of: onCallKeepDidDisplayIncomingCall
  // registers the new call in callkeepMap before signInByNotification runs, so without
  // it that call would count as an ongoing call and block its own account sign in
  hasAnyCall = (ignore?: { callkeepUuid?: string; pnId?: string }) => {
    const isIgnored = (callkeepUuid?: string, pnId?: string) =>
      (!!ignore?.callkeepUuid && ignore.callkeepUuid === callkeepUuid) ||
      (!!ignore?.pnId && ignore.pnId === pnId)
    return !!(
      Object.values(this.callkeepMap).some(
        k => !isIgnored(k.uuid, k.incomingPnData?.id),
      ) ||
      ctx.sip.phone?.getSessionCount() ||
      this.calls.some(c => !isIgnored(c.callkeepUuid, c.pnId))
    )
  }

  // tell the user a pn of another account was refused. on android the native call
  // screen is brought to front right after, so a js toast would be hidden behind it
  // and the message must go to that screen instead. excludeUuid is the refused call,
  // the message belongs on the screen of the call already running. inApp: the user
  // tapped in the app (Settings > Accounts), so the app toast is seen where they are.
  // acc: the account of the refused call: the toast says a call to it was ended
  // (board android-call-switch-refused; 'user · tenant' like Settings > Accounts)
  showCannotSwitchAccountDuringCall = async (
    o: {
      excludeUuid?: string
      inApp?: boolean
      acc?: Pick<Account, 'pbxUsername' | 'pbxTenant'>
      // board android-notify-switch-refused: a notification tap, not a call
      notify?: boolean
    } = {},
  ) => {
    const uuid =
      this.getOngoingCall()?.callkeepUuid ||
      Object.keys(this.callkeepMap).find(k => k !== o.excludeUuid)
    const who = o.acc
      ? [o.acc.pbxUsername, o.acc.pbxTenant].filter(Boolean).join(' · ')
      : ''
    const msg = !o.acc
      ? intl`Cannot switch account during a call`
      : o.notify
        ? intl`Can’t open this now: it is for ${who}, and you can’t switch accounts during a call. Open it after the call.`
        : intl`A call to ${who} was ended: you can’t switch accounts during a call.`
    // an outgoing call has a callkeepUuid but no native call screen, so the uuid alone
    // does not tell us where the message can be seen
    const hasCallScreen =
      !o.inApp &&
      isAndroid &&
      !!uuid &&
      (await BrekekeUtils.hasIncomingCallActivity(uuid))
    if (hasCallScreen && uuid) {
      BrekekeUtils.toast(uuid, msg, '', 'warning')
      BrekekeUtils.onPageCallManage(uuid)
      return
    }
    if (!ctx.toast.items.find(v => v.msg === msg)) {
      ctx.toast.warning(msg, 3000)
    }
  }

  // to check if has any active call or it is outgoing call
  hasActiveCall = () =>
    this.calls.some(
      c => !c.incoming || c.answered || c.sessionStatus === 'connected',
    )
}

ctx.call = new CallStore()
// board incoming-android-waiting: the android ring page of a 2nd call says 'Hold and answer'
// while another call is answered; a call answered in the app has no ring page, so tell java
reaction(
  () => ctx.call.calls.filter(c => c.answered).length,
  n => BrekekeUtils.setJsAnsweredSize(n),
)
reaction(
  () => ctx.auth?.resourceLines?.map(l => l.key + l.value).join(),
  () => ctx.call.syncRingingCallers(),
)

export type TCallKeepAction = 'answerCall' | 'rejectCall'
type TCallKeepIds = Partial<Pick<Call, 'callkeepUuid' | 'pnId'>>
