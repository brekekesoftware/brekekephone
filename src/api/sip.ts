import { hangupOptions } from '#/utils/hangupOptions'
import EventEmitter from 'eventemitter3'
import { Linking } from 'react-native'
import { AppState } from 'react-native'

import { getCameraSourceIds } from '#/api/getCameraSourceId'
import { watchLostInvite } from '#/api/lostInvite'
import type { CallOptions, Session, Sip } from '#/brekekejs'
import { isAndroid, isWeb } from '#/config'
import { embedApi } from '#/embed/embedApi'
import { isEmbed } from '#/embed/polyfill'
import type { Account, AccountUnique } from '#/stores/accountStore'
import { pnPhoneIndex, toPhoneIndex } from '#/stores/accountStore'
import type { Call, CallConfig } from '#/stores/Call'
import { cancelRecentPn } from '#/stores/cancelRecentPn'
import { getPbxName, getPbxNameWithUpdateContact } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { isNetworkLostEnd } from '#/utils/isNetworkLostEnd'
import { jsonSafe } from '#/utils/jsonSafe'
import { jsonStable } from '#/utils/jsonStable'
import { findPassedOnCaller } from '#/utils/passedOn'
import { passedOnNames } from '#/utils/passedOnNames'
import { shouldHangupOnMicError } from '#/utils/micErrorHangup'
import { showNetworkLostToast } from '#/utils/networkLostToast'
import type { ParsedPn } from '#/utils/PushNotification-parse'
import { resetProcessedPn } from '#/utils/PushNotification-parse'
import { toBoolean } from '#/utils/string'
import {
  isNoActivityError,
  noActivityRetryDelay,
} from '#/utils/videoNoActivityRetry'
import { waitTimeout } from '#/utils/waitTimeout'

type DeviceInputWeb = {
  deviceId: string
  kind: string
  label: string
  groupId: string
  facing: string
}
export class SIP extends EventEmitter {
  phone?: Sip
  reconnectInCall = () => {}
  currentCamera?: string

  cameraIds?: DeviceInputWeb[] = []
  // passed-on calls by session id: the real caller and the colleague (board incoming-passed)
  private passedOn: {
    [id: string]: Pick<Call, 'partyNumber' | 'partyName' | 'passedBy'>
  } = {}
  // the real caller once found, for a session-started handler that awaited longer than the look-up
  passedOnOf = (id: string) => this.passedOn[id]
  private lookUpPassedOn = async (p: Partial<Call>) => {
    const { id, pbxTenant, pbxRoomId, pbxUsername, partyNumber } = p
    if (!id || !p.incoming || !pbxTenant || !pbxRoomId || !partyNumber) {
      return
    }
    const talkers = await ctx.pbx
      .getTalkerInfo(pbxTenant, pbxRoomId)
      .catch(() => undefined)
    const caller = findPassedOnCaller(talkers, pbxUsername || '', partyNumber)
    if (!caller || ctx.call.callTerminated[id]) {
      return
    }
    ctx.contact.updateContact(caller)
    const names = await passedOnNames({
      caller,
      from: partyNumber,
      fromName: p.partyName,
      known: n => getPbxName({ partyNumber: n }),
      fetch: ids => ctx.pbx.getExtraUsers(ids),
    })
    if (ctx.call.callTerminated[id]) {
      return
    }
    const o = { partyNumber: caller, ...names }
    this.passedOn[id] = o
    console.log(`SIP debug: call ${id} passed on by ${partyNumber}`)
    this.emit('session-updated', { id, ...o })
  }
  private init = async (o: SipLoginOption) => {
    this.cameraIds = await getCameraSourceIds()

    this.currentCamera =
      this.cameraIds?.[0]?.deviceId || (isWeb ? undefined : '1')

    const phone = getWebrtcClient(o.dtmfSendPal, this.currentCamera)
    this.phone = phone

    // emit to embed api
    if (isEmbed) {
      embedApi.emit('webrtcclient', phone)
    }

    const h = (ev: { phoneStatus: string }) => {
      if (!ev) {
        return
      }
      if (ev.phoneStatus === 'started') {
        this.emit('connection-started')
        return
      }
      const s = ev.phoneStatus
      if (s === 'stopping' || s === 'stopped') {
        phone._removeEventListenerPhoneStatusChange?.()
        this.emit('connection-stopped', ev)
        console.log(`SIP PN debug: phoneStatusChanged: phoneStatus=${s}`)
        this.phone?._removeEventListenerPhoneStatusChange?.()
        this.phone = undefined
      }
    }
    phone.addEventListener('phoneStatusChanged', h)
    phone._removeEventListenerPhoneStatusChange = () => {
      phone._removeEventListenerPhoneStatusChange = undefined
      phone.removeEventListener('phoneStatusChanged', h)
    }

    const computeCallPatch = async (ev: Session) => {
      const m = ev.incomingMessage
      const extraHeaders = ev.rtcSession?._request?.extraHeaders || []
      const xPbxRpi = extraHeaders.find(header =>
        header.startsWith('X-PBX-RPI:'),
      )
      const isOutgoing = ev.rtcSession.direction === 'outgoing'
      // For outgoing calls: prioritize X-PBX-RPI from INVITE request (e.g. gaisen-6261/2)
      // over 180/183 response (e.g. line/2 from Resource Map) to preserve correct lineValue
      const line = isOutgoing
        ? xPbxRpi?.split(':')?.[1] || m?.getHeader('X-PBX-RPI')
        : m?.getHeader('X-PBX-RPI') || xPbxRpi?.split(':')?.[1]
      const withSDP = isOutgoing && ev.sessionStatus === 'progress' && !!m?.body
      // Mark paging auto-answer (Call-Info: ;answer-after=0) so JS state matches
      const isCtiAutoAnswer =
        !isOutgoing && !!m?.getHeader('Call-Info')?.includes('answer-after=0')
      //
      const rawPartyNumber = ev.rtcSession.remote_identity.uri.user
      const partyNumber =
        (isOutgoing && ctx.call.parkPickupCallMap[rawPartyNumber]) ||
        rawPartyNumber

      let partyName = ev.rtcSession.remote_identity.display_name
      if (
        (!partyName || partyName.startsWith('uc')) &&
        partyNumber.startsWith('uc')
      ) {
        partyName =
          ctx.chat.getGroupById(partyNumber.replace('uc', ''))?.name ||
          partyName ||
          partyNumber
      }
      const d = await ctx.auth.getCurrentDataAsync()
      // update phonebook info
      ctx.contact.updateContact(partyNumber)
      partyName =
        partyName ||
        (await getPbxNameWithUpdateContact(partyNumber)) ||
        d?.recentCalls.find(c => c.partyNumber === partyNumber)?.partyName ||
        partyNumber
      //
      const arr = m?.getHeader('X-PBX-Session-Info')?.split(';')
      const patch: Partial<Call> = {
        line: line?.trim(),
        rawSession: ev,
        id: ev.sessionId,
        pnId: m?.getHeader('X-PN-ID'),
        incoming: ev.rtcSession.direction === 'incoming',
        partyNumber,
        partyName,
        localVideoEnabled: ev.withVideo,
        remoteVideoEnabled: ev.remoteWithVideo,
        sessionStatus: ev.sessionStatus,
        callConfig: getCallConfigFromHeader(m?.getHeader('X-WEBPHONE-CALL')),
        answered: ev.sessionStatus === 'connected',
        isAutoAnswer: isCtiAutoAnswer || undefined,
        voiceStreamObject: ev.remoteStreamObject,
        withSDP,
        earlyMedia: withSDP ? ev.remoteStreamObject : null,
        partyImageUrl: m?.getHeader('X-PBX-IMAGE-RINGING'),
        talkingImageUrl: m?.getHeader('X-PBX-IMAGE-TALKING'),
        partyImageSize: m?.getHeader('X-PBX-IMAGE-SIZE'),
        sipRingingImageUrl: m?.getHeader('X-PBX-IMAGE-RINGING'),
        sipRingingImageSize: m?.getHeader('X-PBX-IMAGE-SIZE'),
        // outgoing calls must not pick up X-URL-Info from the 180/200 responses:
        // it makes updatePhoneState fire on calls we placed (aiphone nurse call)
        urlInfo: isOutgoing ? undefined : m?.getHeader('X-URL-Info'),
        pbxTenant: arr?.[0],
        pbxRoomId: arr?.[1],
        pbxTalkerId: arr?.[2],
        pbxUsername: arr?.[3],
        ringtoneFromSip: m?.getHeader('X-Ringtone'),
      }
      if (!patch.pbxTalkerId) {
        delete patch.pbxTalkerId
      }
      // keep the real caller once found (each status change rebuilds the patch from From)
      Object.assign(patch, this.passedOn[ev.sessionId])
      for (const k in patch) {
        if (patch[k] === undefined) {
          delete patch[k]
        }
      }
      console.log(
        `SIP debug: call ${patch.id} ${patch.sessionStatus} incoming=${patch.incoming} image=${patch.partyImageUrl || 'none'}`,
      )
      return patch
    }

    // sessionId: "1"
    // sessionStatus: "dialing"
    // answering: false
    // audio: true
    // video: false
    // remoteStreamObject: MediaStream{...}
    // localStreamObject: MediaStream{...}
    // remoteWithVideo: false
    // withVideo: true
    // shareStream: false
    // exInfo: ""
    // muted: {main: false, videoClient: false}
    // localVideoStreamObject: null
    // videoClientSessionTable: {}
    // rtcSession: RTCSession{...}
    // incomingMessage: null
    // remoteUserOptionsTable: {}
    // analyser: null
    phone.addEventListener('sessionCreated', async ev => {
      if (!ev) {
        return
      }
      // its own JsSIP listener, before any await: the library's sessionStatusChanged
      // drops the cause of the end
      ev.rtcSession?.on('ended', (e: { originator: string; cause: string }) => {
        if (isNetworkLostEnd(e)) {
          showNetworkLostToast()
        }
      })
      const p = await computeCallPatch(ev)
      this.emit('session-started', p)
      void this.lookUpPassedOn(p)
    })
    phone.addEventListener('sessionStatusChanged', async ev => {
      if (!ev) {
        return
      }
      if (ev.sessionStatus === 'terminated') {
        console.log(`SIP debug: call ${ev.sessionId} terminated`)
        ctx.call.callTerminated[ev.sessionId] = true
        delete this.passedOn[ev.sessionId]
        const rawPartyNumber = ev.rtcSession?.remote_identity?.uri?.user
        if (rawPartyNumber) {
          delete ctx.call.parkPickupCallMap[rawPartyNumber]
        }
        this.emit('session-stopped', ev)
        return
      }
      const p = await computeCallPatch(ev)
      this.emit('session-updated', p)
    })

    phone.addEventListener('videoClientSessionCreated', ev => {
      if (!ev) {
        return
      }
      const session = phone.getSession(ev.sessionId)
      const videoSession =
        session.videoClientSessionTable[ev.videoClientSessionId]
      this.emit('session-updated', {
        id: ev.sessionId,
        localVideoEnabled: true,
        videoSessionId: ev.videoClientSessionId,
        remoteVideoStreamObject: videoSession.remoteStreamObject,
        localStreamObject: session.localVideoStreamObject,
        videoClientSessionTable: Object.entries(
          session.videoClientSessionTable,
        ).map(([key, value]) => ({ ...value, vId: key })),
        remoteUserOptionsTable: session.remoteUserOptionsTable,
      })
    })
    phone.addEventListener('videoClientSessionEnded', ev => {
      if (!ev) {
        return
      }
      const session = phone.getSession(ev.sessionId)
      this.emit('session-updated', {
        id: ev.sessionId,
        videoSessionId: ev.videoClientSessionId,
        remoteVideoStreamObject: null,
        videoClientSessionTable: Object.entries(
          session.videoClientSessionTable,
        ).map(([key, value]) => ({ ...value, vId: key })),
        localStreamObject: session.localVideoStreamObject,
        remoteUserOptionsTable: session.remoteUserOptionsTable,
      })
    })

    phone.addEventListener('remoteUserOptionsChanged', async ev => {
      if (!ev) {
        return
      }

      // TODO: #934 this issue has been fixed somewhere else, can not reproduce
      // however this caused #1010, we remove it here for now

      // videoClientSessionCreated not fired if local caller has phone_id < remote callee phone_id
      //    reproduce:
      //      - caller make video call to callee
      //      - callee answer with video
      //      - callee disable video, then enable again
      //      - issue: -> caller show loading, callee black remote video
      // the issue is because of webrtclient.js but we can not modify it

      // if (
      //   ev.remoteWithVideo &&
      //   isEmpty(ev.videoClientSessionTable) &&
      //   ev.withVideo &&
      //   ev.rtcSession.direction !== 'incoming' &&
      //   !ctx.callStore.getOngoingCall()?.transferring
      // ) {
      //   this.disableVideo(ev.sessionId)
      //   this.enableVideo(ev.sessionId)
      // }

      // toggle on/off video streams (DuyP)
      this.emit('session-updated', {
        id: ev.sessionId,
        remoteUserOptionsTable: ev.remoteUserOptionsTable,
        remoteVideoEnabled: ev.remoteWithVideo,
      })
    })

    phone.addEventListener(
      'rtcErrorOccurred',
      (
        ev: Error & {
          from?: string
          client?: string
          sessionId?: string | null
          error?: Error
        },
      ) => {
        console.error('sip.phone.rtcErrorOccurred:', ev)
        if (
          isAndroid &&
          ev.client === 'video' &&
          ev.sessionId &&
          isNoActivityError(ev.error)
        ) {
          this.retryVideoNoActivity(ev.sessionId)
          return
        }
        if (ev.from !== 'browser' || ev.client !== 'main') {
          return
        }
        if (isWeb) {
          RnAlert.error({
            message: intlDebug`Cannot use the microphone. Allow microphone access for this site and check that a microphone is connected, then try again`,
            err: ev.error,
          })
        } else {
          // design call-mic-failed: Open Settings goes to this app's settings page
          RnAlert.prompt({
            title: intl`Cannot use the microphone`,
            message: intl`Allow Microphone for Brekeke Phone in Settings, then try again.`,
            confirmText: intl`Open Settings`,
            dismissText: intl`Close`,
            onConfirm: () => Linking.openSettings(),
          })
        }
        if (ev.sessionId) {
          // an answered call keeps its old stream (e.g. embed mic switch failed)
          if (shouldHangupOnMicError(ev.sessionId, ctx.call.calls)) {
            this.hangupSession(ev.sessionId)
          }
          return
        }
        // the startCall 3 s reconnect timer redials and asks the mic again; mobile keeps it so its 10 s guard ends the CallKit call
        if (isWeb) {
          ctx.call.stopDial()
        }
        if (ctx.auth.phoneappliEnabled()) {
          ctx.nav.backToPageCallKeypad()
        } else {
          ctx.nav.backToPageCallRecents()
        }
      },
    )

    return phone
  }

  // sessionId -> retries done, of a video sub-call that failed for lack of a react activity
  private videoNoActivityRetries: { [sessionId: string]: number } = {}
  private videoNoActivityAppStateListened = false
  private retryVideoNoActivity = (sessionId: string) => {
    if (!this.videoNoActivityAppStateListened) {
      this.videoNoActivityAppStateListened = true
      // the react activity shows up when the user opens the app: retry right then
      AppState.addEventListener('change', s => {
        if (s === 'active') {
          Object.keys(this.videoNoActivityRetries).forEach(
            this.tryVideoCallAgain,
          )
        }
      })
    }
    const n = this.videoNoActivityRetries[sessionId] || 0
    const delay = noActivityRetryDelay(n)
    if (delay < 0) {
      return
    }
    this.videoNoActivityRetries[sessionId] = n + 1
    console.log(`video no activity: retry #${n + 1} in ${delay}ms`)
    BackgroundTimer.setTimeout(() => this.tryVideoCallAgain(sessionId), delay)
  }
  private tryVideoCallAgain = (sessionId: string) => {
    const p = this.phone as
      (Sip & { _tryVideoCall?: (sessionId: string) => void }) | undefined
    if (!p?.getSession(sessionId)) {
      delete this.videoNoActivityRetries[sessionId]
      return
    }
    p._tryVideoCall?.(sessionId)
  }

  connect = async (o: SipLoginOption, a: AccountUnique) => {
    console.log('SIP PN debug: call sip.stopWebRTC in sip.connect')
    resetProcessedPn()
    this.phone?._removeEventListenerPhoneStatusChange?.()
    this.stopWebRTC()
    const phone = await this.init(o)
    //
    const iceServers = o.pbxTurn ? [o.pbxTurn] : []
    const callOptions = { pcConfig: { iceServers } } as CallOptions
    console.log(
      `SIP PN debug: ice servers ${iceServers.map(s => s.urls).join(' ')} user=${iceServers.some(s => s.username) ? 'yes' : 'no'}`,
    )
    phone.setDefaultCallOptions(callOptions)
    //
    const userAgent = await ctx.auth.getUserAgent(a)
    phone.startWebRTC({
      url: getWssUrl(o.hostname, o.port),
      tls: true,
      user: o.username,
      auth: o.accessToken,
      useVideoClient: true,
      userAgent,
    })
    //
    if (phone._ua) {
      watchLostInvite(phone._ua, `${o.username} ${o.hostname} ${o.port}`)
    }
    console.log('SIP PN debug: added listener on _ua')
    phone._ua?.on('newNotify', e => {
      const data = e?.request?.data
      if (!data) {
        return
      }
      console.log(`SIP PN debug: newNotify fired on _ua data=${data}`)
      const pnIds = parseCanceledPnIds(data)
      if (!pnIds?.length) {
        return
      }
      console.log(`SIP PN debug: newNotify canceled pnIds=${jsonSafe(pnIds)}`)
      pnIds.forEach(cancelRecentPn)
    })
    // the pbx rejects the old token once pal has reconnected, and jssip keeps it in the url while a call holds the ua
    let refreshingToken = false
    let connectAfterRefresh = false
    const refreshTokenInCall = async (connectNow: boolean) => {
      if (!phone.getSessionCount()) {
        return
      }
      connectAfterRefresh ||= connectNow
      if (refreshingToken) {
        return
      }
      refreshingToken = true
      const token = await ctx.pbx
        .createSIPAccessToken(o.username)
        .catch((err: unknown) => {
          console.error('SIP PN debug: createSIPAccessToken failed:', err)
          return undefined
        })
      refreshingToken = false
      const shouldConnect = connectAfterRefresh
      connectAfterRefresh = false
      if (!token || this.phone !== phone) {
        return
      }
      console.log('SIP PN debug: new sip token for the reconnect during a call')
      const param = `Authorization=${encodeURIComponent(token)}`
      ;[phone._ua, phone._vua].forEach(ua => {
        const socket = ua?._transport?.socket
        if (socket?._url) {
          socket._url = socket._url.replace(/Authorization=[^&]*/, param)
        }
        ua?.registrator?.().setExtraHeaders([`Authorization: ${token}`])
        const transport = ua?._transport
        if (
          shouldConnect &&
          transport &&
          !transport.isConnected() &&
          !transport.isConnecting()
        ) {
          console.log('SIP PN debug: connect sip now for the call')
          if (transport.recovery_timer) {
            clearTimeout(transport.recovery_timer)
            transport.recovery_timer = null
          }
          transport.connect()
        }
      })
    }
    // connect at once only after a pal login: on 'disconnected' a failed connect would fire it again in a tight loop
    phone._ua?.on('disconnected', () => refreshTokenInCall(false))
    this.reconnectInCall = () => refreshTokenInCall(true)
  }

  private hackJssipFork = () => {
    const socket = ctx.sip.phone?._ua?._transport?.socket
    if (socket) {
      Object.assign(socket, { __brekekephone_stopped: true })
    }
  }
  stopWebRTC = () => {
    ctx.call.callTerminated = {}
    const count = this.phone?.getSessionCount()
    if (count) {
      console.error(
        `SIP PN debug: sip.stopWebRTC: should not stop because getSessionCount=${count}`,
      )
    }
    this.hackJssipFork()
    if (this.phone) {
      console.log('SIP PN debug: sip.stopWebRTC: call phone.stopWebRTC')
      this.phone.stopWebRTC()
      this.phone = undefined
    } else {
      console.log('SIP PN debug: sip.stopWebRTC: already disconnected')
    }
  }
  destroyWebRTC = () => {
    this.hackJssipFork()
    if (this.phone) {
      console.log('SIP PN debug: sip.destroyWebRTC: call phone.destroyWebRTC')
      this.phone.destroyWebRTC()
      this.phone = undefined
    } else {
      console.log('SIP PN debug: sip.destroyWebRTC: already disconnected')
    }
  }

  // userEnds: the user's reject or hang up (486 on a ringing call); sign-out and tab close keep JsSIP's default
  hangupSession = (sessionId: string, userEnds = false) => {
    const rtc = this.phone?.getSession(sessionId)?.rtcSession
    return rtc?.terminate(userEnds ? hangupOptions(rtc) : {})
  }
  disableMedia = (sessionId: string) => {
    const session = this.phone?.getSession(sessionId)
    session?.remoteStreamObject?.getTracks().forEach(track => {
      track.enabled = false
    })
  }
  enableMedia = (sessionId: string) => {
    const session = this.phone?.getSession(sessionId)
    session?.remoteStreamObject?.getTracks().forEach(track => {
      track.enabled = true
    })
  }
  sendDTMF = async (p: {
    signal: string
    sessionId: string
    tenant: string
    talkerId: string
  }) => {
    if (!this.phone) {
      return
    }
    const c = await ctx.pbx.getConfig()
    const dtmfSendMode = Number(c?.['webrtcclient.dtmfSendMode']) || 0
    this.phone._options.dtmfSendMode = dtmfSendMode
    this.phone.dtmfSendMode = dtmfSendMode
    return !this.phone._options.dtmfSendPal
      ? this.phone.sendDTMF(p.signal, p.sessionId)
      : ctx.pbx.sendDTMF(p.signal, p.tenant, p.talkerId)
  }
  enableLocalVideo = (sessionId: string) =>
    this.phone?.setWithVideo(sessionId, true)
  disableLocalVideo = (sessionId: string) =>
    this.phone?.setWithVideo(sessionId, false)
  setMuted = (muted: boolean, sessionId: string) => {
    const r = this.phone?.setMuted({ main: muted }, sessionId)
    const mic = this.phone
      ?.getSession(sessionId)
      ?.localStreamObject?.getAudioTracks()
      .map(t => t.enabled)
    console.log(`SIP debug: setMuted ${muted}, mic track enabled: ${mic}`)
    return r
  }
  setMutedVideo = (muted: boolean, sessionId: string) => {
    this.phone?.setMuted({ videoClient: muted }, sessionId)
  }

  switchCamera = async (sessionId: string, isFrontCamera: boolean) => {
    if (!this.phone) {
      return
    }

    // get camera info again for web mobile
    if (this.cameraIds === undefined || this.cameraIds.length === 0) {
      this.cameraIds = await getCameraSourceIds()
    }
    // if don't have camera
    if (this.cameraIds === undefined || this.cameraIds.length === 0) {
      return
    }

    const cameras = this.cameraIds.map(s => s.deviceId)
    if (cameras.length < 2) {
      return
    }

    this.currentCamera = isFrontCamera ? cameras[0] : cameras[1]
    const videoOptions = {
      call: {
        mediaConstraints: sipCreateMediaConstraints(
          this.currentCamera,
          isFrontCamera,
        ),
      },
      answer: {
        mediaConstraints: sipCreateMediaConstraints(
          this.currentCamera,
          isFrontCamera,
        ),
      },
      shareStream: true,
    }

    // web: swap the track on the live video senders; the off/on below left the new sender without frames (ISSCHANGELOG-063)
    if (isWeb && (await this.replaceWebVideoTrack(sessionId, isFrontCamera))) {
      return
    }
    // TODO: find a better way to switch camera still keep connection
    // current: disable video then enable, same with UC desktop
    this.phone?.setWithVideo(sessionId, false, videoOptions)
    this.phone?.setWithVideo(sessionId, true, videoOptions)
  }

  private replaceWebVideoTrack = async (
    sessionId: string,
    isFrontCamera: boolean,
  ) => {
    const s = this.phone?.getSession(sessionId)
    const senders = Object.values(s?.videoClientSessionTable || {}).flatMap(
      v =>
        v.rtcSession?.connection
          ?.getSenders()
          .filter(x => x.track?.kind === 'video') || [],
    )
    if (!s || !senders.length) {
      return false
    }
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia(
        sipCreateMediaConstraints(this.currentCamera, isFrontCamera),
      )
      const track = stream.getVideoTracks()[0]
      await Promise.all(senders.map(x => x.replaceTrack(track)))
      const local = s.localVideoStreamObject
      local?.getVideoTracks().forEach(t => {
        t.stop()
        local.removeTrack(t)
      })
      local?.addTrack(track)
      return true
    } catch (err) {
      stream?.getTracks().forEach(t => t.stop())
      console.error('switchCamera replaceTrack error:', err)
      return false
    }
  }

  checkAndRemovePnTokenViaSip = async (n: ParsedPn) => {
    const acc = await ctx.account.findByPn(n)
    const stale = !!acc && isPnForOtherPhoneIndex(acc, n.sipPn.phoneId)
    const k = n.id || jsonStable(n)
    if (!alreadyRemovePnTokenViaSip[k] && (!acc || stale)) {
      alreadyRemovePnTokenViaSip[k] = true
      // catch: removePnTokenViaSip throws when the registrator is missing, and this
      // call is not awaited - without it that becomes an unhandled rejection
      void removePnTokenViaSip(n).catch(err =>
        console.error('removePnTokenViaSip:', err),
      )
    }
    return stale ? undefined : acc
  }
}
ctx.sip = new SIP()

export interface SipLoginOption {
  hostname: string
  port: string
  username: string
  accessToken: string
  dtmfSendPal: boolean
  pbxTurn?: RTCIceServer
}

const alreadyRemovePnTokenViaSip: { [k: string]: boolean } = {}

// the pbx keeps one pn registration per phone id, so a registration left behind by
// a previous phone index still pushes to this device: the account matches but the
// call has no sip session on it, and answering that callkeep call does nothing.
// findByPn already resolved to the account owning this phone id when one exists, so
// a mismatch here means no account uses that index. a phone id in any other shape
// gives index 0 and is never rejected, it belongs to a setup we must not guess about
const isPnForOtherPhoneIndex = (a: Account, phoneId?: string) => {
  const idx = pnPhoneIndex(a, phoneId)
  if (!idx || idx === toPhoneIndex(a.pbxPhoneIndex)) {
    return false
  }
  console.log(
    `checkAndRemovePnTokenViaSip debug: pn for another phone index phoneId=${phoneId} accountPhoneIndex=${a.pbxPhoneIndex}`,
  )
  return true
}

const removePnTokenViaSip = async (n: ParsedPn) => {
  if (n.callkeepUuid) {
    ctx.call.onCallKeepEndCall(n.callkeepUuid)
  }
  if (!n.sipPn.sipAuth) {
    console.log(
      `checkAndRemovePnTokenViaSip debug: no sip auth token isCall=${n.isCall}`,
    )
    return
  }
  console.log('checkAndRemovePnTokenViaSip debug: begin')
  const phone = getWebrtcClient(toBoolean(n.sipPn.dtmfSendPal))
  const userAgent = await ctx.auth.getUserAgent(n)
  phone.startWebRTC({
    register: false,
    url: getWssUrl(n.pbxHostname, n.sipPn.sipWssPort || n.pbxPort),
    tls: true,
    user: n.sipPn.phoneId,
    auth: n.sipPn.sipAuth,
    useVideoClient: true,
    userAgent,
  })
  const started = await new Promise(async r => {
    phone.addEventListener('phoneStatusChanged', e => {
      if (e.phoneStatus === 'started') {
        r(true)
      }
    })
    await waitTimeout(10000)
    r(false)
  })
  const o = phone._ua?.registrator?.()!
  if (!started || !o) {
    console.log(
      `checkAndRemovePnTokenViaSip debug: started=${started} registrator=${!!o}`,
    )
  }
  o._registered = true
  o.setExtraHeaders(['X-PN-Manage: remove'])
  phone.stopWebRTC()
  console.log('checkAndRemovePnTokenViaSip debug: done')
}

const parseCanceledPnIds = (data?: string) => {
  if (!data || !/Canceled/i.test(data)) {
    return
  }
  const m = data.match(/Content-Length:\s*(\d+)\s*/i)
  if (!m) {
    return
  }
  const i = m.index
  const l = parseInt(m[1])
  if (typeof i !== 'number' || isNaN(l)) {
    return
  }
  const msg = data.substr(i + m[0].length)
  console.log(`parseCanceledPnIds: msg.length=${msg.length} l=${l}`)
  return msg.split(/\n/g).map(s => {
    const lowers = s.toLowerCase()
    if (!lowers.replace(/\s+/g, '').includes(',canceled')) {
      return undefined
    }
    return {
      pnId: s.match(/(\w+)\W*INVITE/)?.[1],
      completedElseWhere: lowers.includes('call completed elsewhere'),
      completedBy: lowers.match(/call completed by ([^"]+)/)?.[0],
    }
  })
}

const getWssUrl = (host?: string, port?: string) =>
  `wss://${host}:${port}/phone`

const sipCreateMediaConstraints = (
  sourceId?: string,
  isFrontCamera?: boolean,
) => {
  // web change config for browser chromium 2016
  // https://bugs.chromium.org/p/chromium/issues/detail?id=614716
  const webVideoConfig = {
    facingMode: isFrontCamera ? 'user' : 'environment',
    deviceId: sourceId ? { exact: sourceId } : undefined,
  }
  const appVideoConfig = {
    mandatory: {
      minWidth: 0,
      minHeight: 0,
      minFrameRate: 0,
    },
    facingMode: isFrontCamera ? 'user' : 'environment',
    optional: sourceId ? [{ sourceId }] : [],
  }
  return {
    audio: false,
    video: isWeb ? webVideoConfig : appVideoConfig,
  } as any as MediaStreamConstraints
}

const getWebrtcClient = (dtmfSendPal = false, sourceId?: string) => {
  const phone = newWebrtcClient(dtmfSendPal, sourceId)
  // wait before an auto answer: the audio recording service on Android needs it (issue 879); was hard-coded in our old copy
  phone.AUTO_ANSWER_WAIT = 500
  return phone
}
const newWebrtcClient = (dtmfSendPal = false, sourceId?: string) =>
  new window.Brekeke.WebrtcClient.Phone({
    logLevel: 'all',
    multiSession: 1,
    defaultOptions: {
      videoOptions: {
        call: {
          mediaConstraints: sipCreateMediaConstraints(sourceId, true),
        },
        answer: {
          mediaConstraints: sipCreateMediaConstraints(sourceId, true),
        },
        shareStream: true,
      },
    },
    dtmfSendPal,
    ctiAutoAnswer: 1,
    eventTalk: 1,
    configuration: {
      socketKeepAlive: 60,
    },
  })

const getCallConfigFromHeader = (config?: string): CallConfig =>
  config
    ? Object.fromEntries(
        config
          .split(';')
          .map(c =>
            c
              .split(':')
              .map(kv => kv.trim())
              .filter(kv => kv),
          )
          .filter(a => a.length === 2),
      )
    : {}
