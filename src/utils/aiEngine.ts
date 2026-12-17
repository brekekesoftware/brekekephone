import type { LlamaContext, RNLlamaOAICompatibleMessage } from 'llama.rn'
import { initLlama } from 'llama.rn'

import { aiMemoryLeft } from '#/utils/aiAudio'
import type { AiLoadFor } from '#/utils/aiLoad'
import { aiLoadFor, aiLoadOpts } from '#/utils/aiLoad'
import { oneAtATime } from '#/utils/aiQueue'
import { speechText } from '#/utils/aiSpeech'

// The on-device LFM3 model. It is loaded only while a feature uses it and
//   released after a short idle time, so the app stays light and calls still come in.
export type AiMessage = RNLlamaOAICompatibleMessage

const idleMs = 30000
let llama: Promise<LlamaContext> | undefined
let loadedFor: AiLoadFor = 'text'
let idle: ReturnType<typeof setTimeout> | undefined
let busy = 0

const load = (dir: string, model: string, mmproj: string, f: AiLoadFor) => {
  // the other kind is let go first, so the two never sit in memory together
  let before: Promise<unknown> = Promise.resolve()
  if (llama && loadedFor !== f) {
    before = llama.then(c => c.release()).catch(() => undefined)
    llama = undefined
  }
  if (!llama) {
    loadedFor = f
    const o = aiLoadOpts(f)
    const l = before
      .then(() =>
        initLlama({
          model: `file://${dir}/${model}`,
          n_ctx: 4096,
          n_batch: o.n_batch,
          n_ubatch: o.n_ubatch,
          n_gpu_layers: 99,
          use_mlock: false,
          // media (card photo, call audio) needs fixed token positions
          ctx_shift: false,
        }),
      )
      .then(async c => {
        await c.initMultimodal({
          path: `file://${dir}/${mmproj}`,
          use_gpu: true,
          ...o.image,
        })
        return c
      })
    llama = l
    l.catch(() => {
      if (llama === l) {
        llama = undefined
      }
    })
  }
  return llama
}

const release = () => {
  const l = llama
  llama = undefined
  l?.then(c => c.release()).catch(() => undefined)
}

// LFM3 may still start with a thinking block (seen on the iPhone: '</think>Sure, …')
//   and model tokens like <|text_end|> (seen in captions on the iPhone)
export const noThink = (t: string) =>
  t
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/^[\s\S]*<\/think>/, '')
    .replace(/<\|[a-z_]+\|>/g, '')
    .trim()

export type AiRunOpts = {
  dir: string
  model: string
  mmproj: string
  messages: AiMessage[]
  maxTokens?: number
  onText?: (text: string) => void
  // audio in, this long: no speech (the model then describes the sound or makes text up) gives '' (aiSpeech.ts)
  speechMs?: number
}

const run = async (o: AiRunOpts) => {
  if (idle) {
    clearTimeout(idle)
    idle = undefined
  }
  busy++
  try {
    const c = await load(o.dir, o.model, o.mmproj, aiLoadFor(o.messages))
    let text = ''
    const r = await c.completion(
      {
        messages: o.messages,
        n_predict: o.maxTokens ?? 256,
        temperature: 0.3,
        // answers only: no thinking block before them (it also costs time)
        jinja: true,
        enable_thinking: false,
        reasoning_format: 'auto',
        stop: ['<|text_end|>', '<|im_end|>'],
      },
      d => {
        if (!o.onText || !d.token) {
          return
        }
        text += d.token
        o.onText(text)
      },
    )
    const tm = r.timings
    const mb = await aiMemoryLeft()
    console.log(
      `ai run: prompt ${tm?.prompt_n} tok ${Math.round(tm?.prompt_per_second || 0)}/s, answer ${tm?.predicted_n} tok ${Math.round(tm?.predicted_per_second || 0)}/s, memory left ${mb} MB`,
    )
    if (o.speechMs) {
      const words = speechText(
        r.text.replace(/<think>[\s\S]*?<\/think>/g, ''),
        o.speechMs,
      )
      if (!words) {
        console.log(`ai no speech: ${r.text.slice(0, 160)}`)
      }
      return words
    }
    return noThink(r.text)
  } finally {
    busy--
    if (!busy) {
      idle = setTimeout(release, idleMs)
    }
  }
}

// one run at a time: captions, the call summary and chat hints can ask at once (aiQueue.ts)
export const aiRun = oneAtATime(run)
export const aiStop = () => llama?.then(c => c.stopCompletion())
export const aiEngineAvailable = true
