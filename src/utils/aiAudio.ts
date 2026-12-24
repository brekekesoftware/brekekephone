import { NativeEventEmitter, NativeModules } from 'react-native'

import { isIos } from '#/config'

// The call audio for the on-device AI (ios/BrekekePhone/BrekekeAiAudio.m,
//   android/.../ai/BrekekeAiAudio.java): one WAV clip per spoken phrase, 'you' from the mic and
//   'them' from the other side.
export type AiClip = {
  who: 'you' | 'them'
  path: string
  at: number
  ms: number
  // how the phone cut it (to read in the log): speech ms, loudest 20 ms, noise floor,
  //   speech in short clips dropped just before it
  speech?: number
  peak?: number
  floor?: number
  dropped?: number
  // Android: the folder start() was given, which tells the call the clip is from
  dir?: string
}
const M = NativeModules.BrekekeAiAudio
export const aiAudioAvailable = !!M
const emitter = M ? new NativeEventEmitter(M) : undefined
export const aiAudioStart = (dir: string) => M?.start(dir)
export const aiAudioStop = () => M?.stop()
// Android: the call's mute is on the WebRTC track, which the native side does not see (the
//   iPhone hears the mic after its mute)
export const aiAudioMuted = (muted: boolean) => {
  if (!isIos) {
    M?.setMuted(muted)
  }
}
// MB left before iOS stops the app (log only); undefined off iOS
export const aiMemoryLeft = (): Promise<number | undefined> =>
  isIos && M
    ? M.memoryLeft().catch(() => undefined)
    : Promise.resolve(undefined)
export const onAiClip = (fn: (c: AiClip) => void) =>
  emitter?.addListener('aiAudioClip', fn as (e: unknown) => void)
