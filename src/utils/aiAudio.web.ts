// Web has no on-device model: no call audio for it.
export type AiClip = {
  who: 'you' | 'them'
  path: string
  at: number
  ms: number
}
export const aiAudioAvailable = false
export const aiAudioStart = (dir: string) => undefined
export const aiAudioStop = () => undefined
export const onAiClip = (fn: (c: AiClip) => void) => undefined
