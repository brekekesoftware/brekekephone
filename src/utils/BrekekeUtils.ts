import { get, set } from 'lodash'
import type { NativeModule } from 'react-native'
import { NativeModules } from 'react-native'

import { isWeb } from '#/config'
import type { TCallKeepAction } from '#/stores/callStore'
import { intl } from '#/stores/intl'

type TBrekekeUtils = {
  // ==========================================================================
  // these methods only available on android
  // android permissions
  permCheckOverlay(): Promise<boolean>
  permRequestOverlay(): Promise<boolean>
  permCheckIgnoringBatteryOptimizations(): Promise<boolean>
  permRequestIgnoringBatteryOptimizations(): Promise<boolean>
  permCheckAndroidLpc(): Promise<boolean>
  permRequestAndroidLpc(): Promise<boolean>
  permDefaultDialer(): Promise<string>
  // android initial notifications
  // rn might not be available yet so need to cache and get from js side
  getInitialNotifications(): Promise<string | null>
  //
  isLocked(): Promise<boolean>
  backToBackground(): void
  hasIncomingCallActivity(uuid: string): Promise<boolean>
  getIncomingCallPendingUserAction(uuid: string): Promise<string>
  prepareIncomingCallNoPush(uuid: string, jsonStr: string): Promise<string>
  closeIncomingCall(uuid: string): void
  closeAllIncomingCalls(): void
  clearProcessedPnIds(): void
  setSignedInAccount(u: string, t: string, h: string, p: string): void
  setPbxConfig(jsonStr: string): void
  setCallConfig(uuid: string, jsonStr: string): void
  setIsAppActive(isAppActive: boolean, isAppActiveLocked: boolean): void
  setTalkingAvatar(
    uuid: string,
    url: string,
    isLarge: boolean,
    urlInfo: string,
    hc: string,
  ): void
  setRingingAvatar(uuid: string, url: string, size: string): void
  setCallerName(uuid: string, name: string, num: string): void
  setPassedBy(uuid: string, by: string): void
  setLine(uuid: string, line: string): void
  setJsCallsSize(n: number): void
  setJsAnsweredSize(n: number): void
  setRecordingStatus(uuid: string, recording: boolean): void
  setIsVideoCall(uuid: string, isVideoCall: boolean, isMuted: boolean): void
  setOnHold(uuid: string, holding: boolean): void
  setIsMute(uuid: string, isMute: boolean): void
  setSpeakerStatus(isSpeakerOn: boolean): void
  setLocale(locale: string): void
  setPhoneappliEnabled(enabled: boolean): void
  setAiphoneNurseCallEnabled(enabled: boolean): void
  setWebviewLogEnabled(enabled: boolean): void
  onCallConnected(uuid: string): void
  onCallKeepAction(uuid: string, action: TCallKeepAction): void
  onPageCallManage(uuid: string): void
  getRingerMode(): Promise<number>
  insertCallLog(number: string, type: CallLogType): void
  cancelMissedCallNotifications(): void
  setUserAgentConfig(userAgentConfig: string): void
  setAudioMode: (mode: number) => void
  // android video conference
  setRemoteStreams: (uuid: string, streams: RemoteStream[]) => void
  setStreamActive: (uuid: string, s: RemoteStream) => void
  setLocalStream: (uuid: string, streamUrl: string) => void
  addStreamToView: (uuid: string, s: RemoteStream) => void
  removeStreamFromView: (uuid: string, vId: string) => void
  setOptionsRemoteStream: (uuid: string, d: RemoteStreamOption[]) => void
  // android ringtone
  getRingtoneOptions(): Promise<string[]>
  startRingtone(
    r: string,
    u: string,
    t: string,
    h: string,
    p: string,
  ): Promise<boolean>
  stopRingtone(): Promise<boolean>
  setShouldSkipPlayRingtone(s: boolean): void
  shouldPlayRingtone(): Promise<boolean>
  // android pending cache and retry pal
  updateRqStatus(uuid: string, name: string, isLoading: boolean): void
  updateConnectionStatus(
    msg: string,
    isConnFailure: boolean,
    isCallWeak: boolean,
  ): void
  updateAnyHoldLoading(isAnyHoldLoading: boolean): void
  toast(
    uuid: string,
    m: string,
    d: string,
    t: 'success' | 'error' | 'warning' | 'info',
  ): void

  // ==========================================================================
  // these methods only available on ios
  webrtcSetAudioEnabled(enabled: boolean, action?: string): void
  playRBT(isLoudSpeaker: boolean): void
  stopRBT(): Promise<void>
  setProximityMonitoring(enabled: boolean): void
  isSpeakerOn(): Promise<boolean>
  resetAudioConfig(): void

  // ==========================================================================
  // these methods available on both
  enableLPC(
    token: string,
    tokenVoip: string,
    username: string,
    host: string,
    port: number,
    remoteSsids: string[],
    localSsid: string,
    tlsKeyHash: string,
  ): void
  disableLPC(): void
  systemUptimeMs(): Promise<number>
  validateRingtone(
    r: string,
    u: string,
    t: string,
    h: string,
    p: string,
  ): Promise<string>
  clearAppCache(): Promise<boolean>
}

export type TNativeModules = {
  BrekekeUtils: NativeModule & TBrekekeUtils
  BrekekeEmitter: NativeModule | null
}

const Polyfill: TBrekekeUtils = {
  // ==========================================================================
  // these methods only available on android
  // android permissions
  permCheckOverlay: () => Promise.resolve(false),
  permRequestOverlay: () => Promise.resolve(false),
  permCheckIgnoringBatteryOptimizations: () => Promise.resolve(false),
  permRequestIgnoringBatteryOptimizations: () => Promise.resolve(false),
  permCheckAndroidLpc: () => Promise.resolve(false),
  permRequestAndroidLpc: () => Promise.resolve(false),
  permDefaultDialer: () => Promise.resolve(''),
  // android initial notifications
  // rn might not be available yet so need to cache and get from js side
  getInitialNotifications: () => Promise.resolve(null),
  //
  isLocked: () => Promise.resolve(false),
  backToBackground: () => undefined,
  hasIncomingCallActivity: () => Promise.resolve(false),
  getIncomingCallPendingUserAction: () => Promise.resolve(''),
  prepareIncomingCallNoPush: (uuid: string) => Promise.resolve(uuid),
  closeIncomingCall: () => undefined,
  closeAllIncomingCalls: () => undefined,
  clearProcessedPnIds: () => undefined,
  setSignedInAccount: () => undefined,
  setPbxConfig: () => undefined,
  setCallConfig: () => undefined,
  setIsAppActive: () => undefined,
  setTalkingAvatar: () => undefined,
  setRingingAvatar: () => undefined,
  setCallerName: () => undefined,
  setPassedBy: () => undefined,
  setLine: () => undefined,
  setJsCallsSize: () => undefined,
  setJsAnsweredSize: () => undefined,
  setRecordingStatus: () => undefined,
  setIsVideoCall: () => undefined,
  setOnHold: () => undefined,
  setIsMute: () => undefined,
  setSpeakerStatus: () => undefined,
  setLocale: () => undefined,
  setPhoneappliEnabled: () => undefined,
  setAiphoneNurseCallEnabled: () => undefined,
  setWebviewLogEnabled: () => undefined,
  onCallConnected: () => undefined,
  onCallKeepAction: () => undefined,
  onPageCallManage: () => undefined,
  getRingerMode: () => Promise.resolve(-1),
  insertCallLog: () => undefined,
  cancelMissedCallNotifications: () => undefined,
  setUserAgentConfig: () => undefined,
  setAudioMode: () => undefined,
  // android video conference
  setRemoteStreams: () => undefined,
  setStreamActive: () => undefined,
  setLocalStream: () => undefined,
  addStreamToView: () => undefined,
  removeStreamFromView: () => undefined,
  setOptionsRemoteStream: () => undefined,
  // android ringtone
  getRingtoneOptions: () => Promise.resolve(staticRingtones as any),
  startRingtone: () => Promise.resolve(false),
  stopRingtone: () => Promise.resolve(false),
  setShouldSkipPlayRingtone: () => undefined,
  shouldPlayRingtone: () => Promise.resolve(false),
  // android pending cache and retry pal
  updateRqStatus: () => undefined,
  updateConnectionStatus: () => undefined,
  updateAnyHoldLoading: () => undefined,
  toast: () => undefined,

  // ==========================================================================
  // these methods only available on ios
  webrtcSetAudioEnabled: () => undefined,
  playRBT: () => undefined,
  stopRBT: () => Promise.resolve(),
  setProximityMonitoring: () => undefined,
  isSpeakerOn: () => Promise.resolve(false),
  resetAudioConfig: () => undefined,

  // ==========================================================================
  // these methods available on both
  enableLPC: () => undefined,
  disableLPC: () => undefined,
  systemUptimeMs: () => Promise.resolve(-1),
  validateRingtone: () => Promise.resolve(''),
  clearAppCache: () => Promise.resolve(false),
}

const M = NativeModules as TNativeModules
export const BrekekeUtils = M.BrekekeUtils || Polyfill
export const BrekekeEmitter = M.BrekekeEmitter || null

if (__DEV__ && !isWeb) {
  const k = Object.keys(M.BrekekeUtils || {})
  console.log(
    `BrekekeUtils debug: found ${k.length} methods` +
      (k.length ? `: ${k.join(', ')}` : ''),
  )
}

// add polyfill
Object.keys(Polyfill)
  .filter(k => typeof get(BrekekeUtils, k) !== 'function')
  .forEach(k => {
    set(BrekekeUtils, k, get(Polyfill, k))
  })

export enum CallLogType {
  INCOMING_TYPE = 1,
  OUTGOING_TYPE = 2,
  MISSED_TYPE = 3,
}

// same convention with default pbx tenant
export const defaultRingtone = '-'
// same convention with system ringtone
export const systemRingtone = '--'
// same with _static in native Ringtone.java
export const staticRingtones = [
  'incallmanager_ringtone',
  // strong typing to make sure not missing static ringtone mp3
] as const

export const staticRingtoneMap: {
  [k in (typeof staticRingtones)[number]]: () => string
} = {
  incallmanager_ringtone: () => intl`Brekeke ringtone`,
}

export type RemoteStream = {
  vId: string
  streamUrl: string
}
export type RemoteStreamOption = Pick<RemoteStream, 'vId'> & {
  enableVideo: boolean
}
