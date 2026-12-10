// Web has no on-device model: AI features stay off there.
export type AiMessage = {
  role: string
  content?:
    string | { type: string; text?: string; image_url?: { url: string } }[]
}
export type AiRunOpts = {
  dir: string
  model: string
  mmproj: string
  messages: AiMessage[]
  maxTokens?: number
  onText?: (text: string) => void
  speechOnly?: boolean
}
export const aiRun = async (o: AiRunOpts): Promise<string> => {
  throw new Error('no on-device model on web')
}
export const aiStop = async () => undefined
export const aiEngineAvailable = false
