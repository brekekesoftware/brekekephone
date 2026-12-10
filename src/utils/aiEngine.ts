import type { LlamaContext, RNLlamaOAICompatibleMessage } from 'llama.rn'
import { initLlama } from 'llama.rn'

// The on-device LFM3 model. It is loaded only while a feature uses it and
//   released after a short idle time, so the app stays light and calls still come in.
export type AiMessage = RNLlamaOAICompatibleMessage

const idleMs = 30000
let llama: Promise<LlamaContext> | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let busy = 0

const load = (dir: string, model: string, mmproj: string) => {
  if (!llama) {
    llama = initLlama({
      model: `file://${dir}/${model}`,
      n_ctx: 4096,
      n_gpu_layers: 99,
      use_mlock: false,
    }).then(async c => {
      await c.initMultimodal({ path: `file://${dir}/${mmproj}`, use_gpu: true })
      return c
    })
    llama.catch(() => (llama = undefined))
  }
  return llama
}

const release = () => {
  const l = llama
  llama = undefined
  l?.then(c => c.release()).catch(() => undefined)
}

export type AiRunOpts = {
  dir: string
  model: string
  mmproj: string
  messages: AiMessage[]
  maxTokens?: number
  onText?: (text: string) => void
}

export const aiRun = async (o: AiRunOpts) => {
  if (idle) {
    clearTimeout(idle)
    idle = undefined
  }
  busy++
  try {
    const c = await load(o.dir, o.model, o.mmproj)
    let text = ''
    const r = await c.completion(
      { messages: o.messages, n_predict: o.maxTokens ?? 256, temperature: 0.3 },
      d => {
        if (!o.onText || !d.token) {
          return
        }
        text += d.token
        o.onText(text)
      },
    )
    return r.text.trim()
  } finally {
    busy--
    if (!busy) {
      idle = setTimeout(release, idleMs)
    }
  }
}

export const aiStop = () => llama?.then(c => c.stopCompletion())
export const aiEngineAvailable = true
