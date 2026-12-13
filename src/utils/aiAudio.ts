import { NativeEventEmitter, NativeModules } from 'react-native'

import { isIos } from '#/config'

// The call audio for the on-device AI (ios/BrekekePhone/BrekekeAiAudio.m): one WAV clip per
//   spoken phrase, 'you' from the mic and 'them' from the other side. Android: not yet.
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
}
const M = isIos ? NativeModules.BrekekeAiAudio : undefined
export const aiAudioAvailable = !!M
const emitter = M ? new NativeEventEmitter(M) : undefined
export const aiAudioStart = (dir: string) => M?.start(dir)
export const aiAudioStop = () => M?.stop()
// MB left before iOS stops the app (log only); undefined off iOS
export const aiMemoryLeft = (): Promise<number | undefined> =>
  M ? M.memoryLeft().catch(() => undefined) : Promise.resolve(undefined)
export const onAiClip = (fn: (c: AiClip) => void) =>
  emitter?.addListener('aiAudioClip', fn as (e: unknown) => void)
