import * as RNFS from '@dr.pogodin/react-native-fs'
import RnAsyncStorage from '@react-native-async-storage/async-storage'
import NetInfo from '@react-native-community/netinfo'
import { action, observable, reaction } from 'mobx'

import { isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import type { AiMessage } from '#/utils/aiEngine'
import { aiEngineAvailable, aiRun } from '#/utils/aiEngine'

const modelUrl =
  'https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF/resolve/main/'
export const aiFiles = [
  { name: 'LFM3-Omni-2B-Q4_K_M.gguf', size: 1099630080 },
  { name: 'mmproj-LFM3-Omni-2B-Q4_K_M.gguf', size: 291586720 },
]
export const aiTotal = aiFiles.reduce((s, f) => s + f.size, 0)
const spaceMargin = 200 * 1024 * 1024
const appendChunk = 4 * 1024 * 1024
// model comes from huggingface.co, not the PBX: retry 30s, 2m, 10m, then stop until the user taps Download
const retryDelays = [30000, 120000, 600000]

export type AiState = 'none' | 'waiting' | 'downloading' | 'ready' | 'failed'
export type AiWait = 'call' | 'wifi' | 'retry' | 'space' | ''
type AiFile = (typeof aiFiles)[0]
// pct while the model works; quotes [time in the call, exact words] when done
export type Summary = {
  pct?: number
  quotes?: [string, string][]
  transcript?: string
}
export type CaptionLine = { you: boolean; text: string; orig?: string }
// lang: the two language names when the words are translated ('Japanese', 'English')
export type Captions = { lines: CaptionLine[]; lang?: [string, string] }
export const cardKeys = [
  'last',
  'first',
  'company',
  'title',
  'work',
  'mobile',
  'email',
] as const
export type CardFields = { [k in (typeof cardKeys)[number]]: string }
// the model may wrap the JSON in words or a code fence: keep the outer braces only
export const parseCard = (text: string): CardFields => {
  const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  const f = {} as CardFields
  cardKeys.forEach(k => {
    f[k] = typeof j[k] === 'string' ? j[k].trim() : ''
  })
  if (!cardKeys.some(k => f[k])) {
    throw new Error('no text on the card')
  }
  return f
}

export class AiStore {
  dir = isWeb ? '' : `${RNFS.DocumentDirectoryPath}/ai`
  @observable accessor state: AiState = 'none'
  @observable accessor wait: AiWait = ''
  @observable accessor done = 0
  @observable accessor secondsLeft = 0
  private wanted = false
  private running: Promise<void> | undefined
  private jobId = 0
  private retries = 0
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private speed = 0
  private sample = { at: 0, bytes: 0 }

  path = (name: string) => `${this.dir}/${name}`

  // the model answers on this phone; null when it is not downloaded (or on web)
  canRun = () => aiEngineAvailable && this.state === 'ready'
  ask = (messages: AiMessage[], maxTokens?: number) =>
    aiRun({
      dir: this.dir,
      model: aiFiles[0].name,
      mmproj: aiFiles[1].name,
      messages,
      maxTokens,
    })

  // captions in a call (design ai-cc-live / ai-cc-trans): the call audio goes to the model
  //   on this phone. false until the app can hear the call audio itself (native audio tap)
  @observable accessor canCaption = false
  @observable accessor captions: { [callId: string]: Captions } = {}
  // the offer sheet when a feature needs the model and it is not on the phone (design ai-model-sheet)
  @observable accessor sheet = false
  onCaptions = (callId: string) => {
    if (this.state !== 'ready') {
      this.set({ sheet: true })
      return
    }
    this.set({ captions: { ...this.captions, [callId]: { lines: [] } } })
  }
  hideCaptions = (callId: string) => {
    const next = { ...this.captions }
    delete next[callId]
    this.set({ captions: next })
  }
  closeSheet = () => this.set({ sheet: false })
  downloadAfterCall = () => {
    this.set({ sheet: false })
    if (this.state === 'none' || this.state === 'failed') {
      this.download()
    }
  }

  // call summary on the call's page (design ai-off / ai-processing / ai-done), by recent call id.
  //   Shown only when the app can hear the call audio (canCaption)
  @observable accessor summarize = false
  @observable accessor summaries: { [id: string]: Summary } = {}
  setSummarize = (on: boolean) => {
    this.set({ summarize: on })
    RnAsyncStorage.setItem('aiSummarize', on ? '1' : '')
  }
  stopSummary = (id: string) => {
    const next = { ...this.summaries }
    delete next[id]
    this.set({ summaries: next })
  }

  // reply hints per chat: 'wait' while the model writes them (design ai-reply-wait)
  @observable accessor hints: { [thread: string]: string[] | 'wait' } = {}
  private hintedId: { [thread: string]: string } = {}
  makeHints = async (
    thread: string,
    msgs: { me: boolean; text: string; id: string }[],
  ) => {
    const last = msgs[msgs.length - 1]
    if (
      !this.canRun() ||
      !last ||
      last.me ||
      this.hintedId[thread] === last.id
    ) {
      return
    }
    this.hintedId[thread] = last.id
    this.setHints(thread, 'wait')
    const chat = msgs
      .slice(-6)
      .map(m => `${m.me ? 'Me' : 'Them'}: ${m.text}`)
      .join('\n')
    try {
      const text = await this.ask(
        [
          {
            role: 'system',
            content:
              'You suggest replies in a work chat. Write 3 short replies I could send next, each at most 5 words, in the same language as the chat. One per line, no numbers, no quotes.',
          },
          { role: 'user', content: chat },
        ],
        60,
      )
      const lines = text
        .split('\n')
        .map(l => l.replace(/^[-*\d.)\s"「]+|["」]+$/g, '').trim())
        .filter(Boolean)
        .slice(0, 3)
      if (this.hintedId[thread] === last.id) {
        this.setHints(thread, lines.length ? lines : undefined)
      }
    } catch (err) {
      console.log('ai hints failed', err)
      this.setHints(thread, undefined)
    }
  }
  clearHints = (thread: string) => {
    if (this.hints[thread]) {
      this.setHints(thread, undefined)
    }
  }
  private setHints = action(
    (thread: string, h: string[] | 'wait' | undefined) => {
      const next = { ...this.hints }
      if (h) {
        next[thread] = h
      } else {
        delete next[thread]
      }
      this.hints = next
    },
  )

  // business card photo -> phonebook fields (design ai-card-form); the photo is not kept
  readCard = async (photo: string): Promise<CardFields> => {
    try {
      const text = await this.ask(
        [
          {
            role: 'system',
            content:
              'You read business card photos. Answer with one JSON object only, keys: last, first, company, title, work, mobile, email. last is the family name, first the given name, title the job title, work the office phone, mobile the mobile phone. Copy the text exactly as printed, in its own script; use "" for a key not on the card.',
          },
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: photo } },
              { type: 'text', text: 'Read this card.' },
            ],
          },
        ],
        300,
      )
      return parseCard(text)
    } finally {
      if (photo.startsWith('file://')) {
        RNFS.unlink(photo.slice(7)).catch(() => undefined)
      }
    }
  }

  init = async () => {
    const sizes = await Promise.all(aiFiles.map(f => this.sizeOf(f.name)))
    const parts = await Promise.all(
      aiFiles.map(f => this.sizeOf(`${f.name}.part`)),
    )
    const ready = aiFiles.every((f, i) => sizes[i] === f.size)
    this.set({
      summarize: (await RnAsyncStorage.getItem('aiSummarize')) === '1',
    })
    this.set({
      state: ready ? 'ready' : 'none',
      done: sizes.reduce((s, n, i) => s + (n || parts[i]), 0),
    })
    if (!ready && (await RnAsyncStorage.getItem('aiWanted')) === '1') {
      this.download()
    }
    reaction(
      () => ctx.call.calls.length > 0,
      inCall => (inCall ? this.pause('call') : this.tick()),
    )
    NetInfo.addEventListener(s =>
      s.type !== 'wifi' ? this.pause('wifi') : this.tick(),
    )
  }

  download = () => {
    this.wanted = true
    this.retries = 0
    RnAsyncStorage.setItem('aiWanted', '1')
    this.set({ state: 'waiting', wait: '' })
    this.tick()
  }
  cancel = async () => {
    await this.stop()
    await Promise.all(
      aiFiles.map(f => this.remove(`${f.name}.part`, `${f.name}.chunk`)),
    )
    this.set({ state: 'none', done: 0, secondsLeft: 0 })
  }
  deleteModel = async () => {
    await this.stop()
    if (await RNFS.exists(this.dir)) {
      await RNFS.unlink(this.dir)
    }
    this.set({ state: 'none', done: 0, secondsLeft: 0 })
  }

  private stop = async () => {
    this.pause('')
    this.stopWanting()
    await this.running
  }
  private stopWanting = () => {
    this.wanted = false
    clearTimeout(this.retryTimer)
    RnAsyncStorage.removeItem('aiWanted')
  }
  private pause = (wait: AiWait) => {
    if (!this.wanted) {
      return
    }
    if (this.jobId) {
      RNFS.stopDownload(this.jobId)
    }
    this.set({ state: 'waiting', wait })
  }
  private tick = async () => {
    if (!this.wanted || this.running) {
      return
    }
    if (ctx.call.calls.length) {
      this.set({ state: 'waiting', wait: 'call' })
      return
    }
    if ((await NetInfo.fetch()).type !== 'wifi') {
      this.set({ state: 'waiting', wait: 'wifi' })
      return
    }
    this.running = this.run()
    await this.running
    this.running = undefined
    // a call or Wi-Fi change during the run was skipped by the running check above
    if (this.wanted && this.state === 'waiting' && this.wait !== 'retry') {
      this.tick()
    }
  }
  private run = async () => {
    try {
      await RNFS.mkdir(this.dir)
      const { freeSpace } = await RNFS.getFSInfo()
      if (freeSpace < aiTotal - this.done + spaceMargin) {
        this.stopWanting()
        this.set({ state: 'failed', wait: 'space' })
        return
      }
      this.sample = { at: 0, bytes: 0 }
      this.set({ state: 'downloading', wait: '' })
      for (const f of aiFiles) {
        await this.downloadFile(f)
        if (!this.wanted || this.state !== 'downloading') {
          return
        }
      }
      this.stopWanting()
      this.set({ state: 'ready', wait: '', secondsLeft: 0 })
    } catch (err) {
      console.error('aiStore.run error', err)
      if (!this.wanted || this.state !== 'downloading') {
        return
      }
      if (this.retries >= retryDelays.length) {
        this.stopWanting()
        this.set({ state: 'failed', wait: '' })
        return
      }
      this.set({ state: 'waiting', wait: 'retry' })
      this.retryTimer = setTimeout(() => {
        this.set({ wait: '' })
        this.tick()
      }, retryDelays[this.retries++])
    } finally {
      this.jobId = 0
    }
  }

  private downloadFile = async (f: AiFile) => {
    if ((await this.sizeOf(f.name)) === f.size) {
      return
    }
    const part = this.path(`${f.name}.part`)
    const chunk = this.path(`${f.name}.chunk`)
    await this.appendChunkToPart(part, chunk)
    const have = await this.sizeOf(`${f.name}.part`)
    if (have < f.size) {
      // the library drops headers when it follows a redirect, so resolve the CDN url first or Range is lost
      const url = (await fetch(modelUrl + f.name, { method: 'HEAD' })).url
      const doneBefore = this.done - have
      const job = RNFS.downloadFile({
        fromUrl: url,
        toFile: have ? chunk : part,
        headers: have ? { Range: `bytes=${have}-` } : undefined,
        progressInterval: 1000,
        progress: r => this.onProgress(doneBefore + have + r.bytesWritten),
      })
      this.jobId = job.jobId
      // not job.promise.finally(): undefined on Android release, the retry then appended a second stream
      let r: RNFS.DownloadResultT
      try {
        r = await job.promise
      } finally {
        await this.appendChunkToPart(part, chunk)
      }
      if (r.statusCode === 200 && have) {
        throw new Error('server ignored Range')
      }
      if (r.statusCode !== 200 && r.statusCode !== 206) {
        throw new Error(`status ${r.statusCode}`)
      }
    }
    const size = await this.sizeOf(`${f.name}.part`)
    if (size !== f.size) {
      if (size > f.size) {
        await this.remove(`${f.name}.part`)
        this.set({ done: this.done - size })
      }
      throw new Error(`size ${size} expected ${f.size}`)
    }
    await RNFS.moveFile(part, this.path(f.name))
  }

  private appendChunkToPart = async (part: string, chunk: string) => {
    if (!(await RNFS.exists(chunk))) {
      return
    }
    const { size } = await RNFS.stat(chunk)
    for (let pos = 0; pos < size; pos += appendChunk) {
      await RNFS.appendFile(
        part,
        await RNFS.read(chunk, appendChunk, pos, 'base64'),
        'base64',
      )
    }
    await RNFS.unlink(chunk)
  }

  private onProgress = (done: number) => {
    const now = Date.now()
    const { at, bytes } = this.sample
    if (at && now > at) {
      const s = ((done - bytes) * 1000) / (now - at)
      this.speed = this.speed ? this.speed * 0.8 + s * 0.2 : s
    }
    this.sample = { at: now, bytes: done }
    this.set({
      done,
      secondsLeft: this.speed ? Math.round((aiTotal - done) / this.speed) : 0,
    })
  }

  private sizeOf = async (name: string) =>
    (await RNFS.exists(this.path(name)))
      ? (await RNFS.stat(this.path(name))).size
      : 0
  private remove = (...names: string[]) =>
    Promise.all(
      names.map(async n => {
        if (await RNFS.exists(this.path(n))) {
          await RNFS.unlink(this.path(n))
        }
      }),
    )
  private set = action((p: Partial<AiStore>) => Object.assign(this, p))
}

ctx.ai = new AiStore()
if (!isWeb) {
  ctx.ai.init()
}
