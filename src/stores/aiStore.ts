import * as RNFS from '@dr.pogodin/react-native-fs'
import RnAsyncStorage from '@react-native-async-storage/async-storage'
import NetInfo from '@react-native-community/netinfo'
import { action, observable, reaction } from 'mobx'

import { isAndroid, isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import type { AiClip } from '#/utils/aiAudio'
import {
  aiAudioAvailable,
  aiAudioMuted,
  aiAudioStart,
  aiAudioStop,
  aiMemoryLeft,
  onAiClip,
} from '#/utils/aiAudio'
import type { CardFields } from '#/utils/aiCard'
import { parseCard } from '#/utils/aiCard'
import { headUrl, rejectOnDrop } from '#/utils/aiDownload'
import type { AiMessage } from '#/utils/aiEngine'
import { aiEngineAvailable, aiRun, aiStop } from '#/utils/aiEngine'
import { cleanHints, fillHints, hintPrompt } from '#/utils/aiHints'
import { memoryRoom, mmss, pickLines, worthSummary } from '#/utils/aiSummary'
import { translation } from '#/utils/aiTranslate'
import { aiUsesOf } from '#/utils/aiUses'
import { deviceMemory } from '#/utils/device'

const modelUrl =
  'https://huggingface.co/LiquidAI/LFM3-Omni-2B-GGUF/resolve/main/'
export const aiFiles = [
  { name: 'LFM3-Omni-2B-Q4_K_M.gguf', size: 1099630080 },
  { name: 'mmproj-LFM3-Omni-2B-Q4_K_M.gguf', size: 291586720 },
]
export const aiTotal = aiFiles.reduce((s, f) => s + f.size, 0)
const spaceMargin = 200 * 1024 * 1024
const appendChunk = 4 * 1024 * 1024
// model comes from huggingface.co, not the PBX: 3 tries (the failed card says so), 30s and 10m
//   apart, then stop until the user taps Download
const retryDelays = [30000, 600000]

export type AiState = 'none' | 'waiting' | 'downloading' | 'ready' | 'failed'
export type AiWait = 'call' | 'wifi' | 'retry' | 'space' | ''
type AiFile = (typeof aiFiles)[0]
type HeardLine = {
  who: 'you' | 'them'
  at: number
  text: string
  orig?: string
  lang?: [string, string]
}
const jaText = /[\u3040-\u30ff\u3400-\u9fff]/
// pct while the model works; quotes [time in the call, exact words] when done
export type Summary = {
  pct?: number
  quotes?: [string, string][]
  transcript?: string
}
// n: the line's number in the call (stays when older lines leave)
export type CaptionLine = {
  you: boolean
  text: string
  orig?: string
  n?: number
}
// lang: the two language names when the words are translated ('Japanese', 'English')
export type Captions = { lines: CaptionLine[]; lang?: [string, string] }

// MB the app must have left before the call summary runs (memoryRoom, aiSummary.ts)
const summaryMinMb = 400
const sleepMs = (ms: number) => new Promise(r => setTimeout(r, ms))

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
  canRun = () =>
    aiEngineAvailable && !!this.uses().length && this.state === 'ready'
  // none on an Android phone with little memory: no download, no model, no AI rows
  uses = () => aiUsesOf(isAndroid, deviceMemory())
  canReadCard = () => this.canRun() && this.uses().includes('card')
  ask = (messages: AiMessage[], maxTokens?: number, speechMs?: number) =>
    aiRun({
      speechMs,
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
    this.stopped[id] = true
    aiStop()
    this.setSummary(id, undefined)
  }
  deleteSummaries = () => {
    this.set({ summaries: {} })
    this.saveSummaries()
  }
  private stopped: { [id: string]: boolean } = {}
  private setSummary = (id: string, v: Summary | undefined) => {
    const next = { ...this.summaries }
    if (v) {
      next[id] = v
    } else {
      delete next[id]
    }
    this.set({ summaries: next })
    if (!v || v.quotes) {
      this.saveSummaries()
    }
  }
  private saveSummaries = () => {
    const done = Object.fromEntries(
      Object.entries(this.summaries).filter(([, v]) => v.quotes),
    )
    RnAsyncStorage.setItem('aiSummaries', JSON.stringify(done))
  }

  // ---- the call audio (BrekekeAiAudio): captions live, the summary after the call
  private heard: {
    [callId: string]: { dir: string; clips: AiClip[]; lines: HeardLine[] }
  } = {}
  private hearing = ''
  private live = Promise.resolve()
  private hearCalls = () => {
    onAiClip(this.onClip)
    reaction(
      () => {
        const c = ctx.call.calls.find(
          x => x.id === ctx.call.ongoingCallId && x.answered,
        )
        return c &&
          this.state === 'ready' &&
          (this.summarize || this.captions[c.id])
          ? c.id
          : ''
      },
      id => {
        if (id === this.hearing) {
          return
        }
        if (this.hearing) {
          aiAudioStop()
        }
        this.hearing = id
        if (!id) {
          return
        }
        if (!this.heard[id]) {
          this.heard[id] = {
            dir: `${this.dir}/calls/${id}`,
            clips: [],
            lines: [],
          }
        }
        // before the start: a muted mic is never heard
        aiAudioMuted(!!ctx.call.calls.find(x => x.id === id)?.muted)
        aiAudioStart(this.heard[id].dir)
      },
    )
    reaction(
      () => !!ctx.call.calls.find(x => x.id === ctx.call.ongoingCallId)?.muted,
      aiAudioMuted,
    )
  }
  private onClip = (clip: AiClip) => {
    // Android names the clip's folder: after a swap the last phrase is still the other call's
    const id = clip.dir
      ? Object.keys(this.heard).find(k => this.heard[k].dir === clip.dir) || ''
      : this.hearing
    const h = this.heard[id]
    if (!h) {
      return
    }
    h.clips.push(clip)
    console.log(
      `ai clip ${clip.who} at ${clip.at} ms ${clip.ms} speech ${clip.speech} peak ${clip.peak} floor ${clip.floor} dropped ${clip.dropped}`,
    )
    if (!this.captions[id]) {
      return
    }
    // one clip at a time, in order: the model runs one answer at a time
    this.live = this.live.then(async () => {
      if (!this.captions[id]) {
        return
      }
      const l = await this.hear(clip).catch(err => {
        console.log('ai hear failed', err)
        return undefined
      })
      if (!l) {
        return
      }
      console.log(`ai heard ${l.who}: ${l.text}${l.orig ? ` | ${l.orig}` : ''}`)
      h.lines.push(l)
      const cc = this.captions[id]
      if (!cc) {
        return
      }
      const lines = [
        ...cc.lines,
        {
          you: l.who === 'you',
          text: l.text,
          orig: l.orig,
          n: (cc.lines[cc.lines.length - 1]?.n ?? 0) + 1,
        },
      ]
      this.set({
        captions: {
          ...this.captions,
          [id]: { lines: lines.slice(-20), lang: l.lang || cc.lang },
        },
      })
    })
  }
  // one clip -> its words; words in the other language get a translation (design ai-cc-trans)
  // 'Respond in text.' (model card): audio in makes the model answer in text + speech, and the words stop at
  //   its first speech part (iPhone: 'Hello, accounts here. Your'); made-up text on noise is dropped (aiSpeech.ts)
  private hear = async (clip: AiClip): Promise<HeardLine | undefined> => {
    const text = (
      await this.ask(
        [
          {
            role: 'system',
            content:
              'You write down speech exactly as spoken, in the language spoken. Japanese speech is written in Japanese. Respond in text.',
          },
          {
            role: 'user',
            content: [
              {
                type: 'input_audio',
                input_audio: { format: 'wav', url: `file://${clip.path}` },
              },
              {
                type: 'text',
                text: 'Transcribe this audio exactly, word for word, in the language that is spoken.',
              },
            ],
          },
        ],
        160,
        clip.ms || 8000,
      )
    ).trim()
    if (!text) {
      return
    }
    const ja = ctx.intl.locale === 'ja'
    const spokenJa = jaText.test(text)
    if (ja === spokenJa) {
      return { who: clip.who, at: clip.at, text }
    }
    const to = ja ? 'Japanese' : 'English'
    const tr = await this.ask(
      [
        {
          role: 'system',
          content: `Translate the user's words into ${to}. Answer with the translation only.`,
        },
        { role: 'user', content: text },
      ],
      160,
    )
    const shown = translation(tr, ja)
    if (!shown) {
      // the model answered in the wrong language: show the words as heard, once
      return { who: clip.who, at: clip.at, text }
    }
    const names = [intl`Japanese`, intl`English`]
    return {
      who: clip.who,
      at: clip.at,
      text: shown,
      orig: text,
      lang: ja ? [names[1], names[0]] : [names[0], names[1]],
    }
  }
  // addCallHistory: the call is over and has its Recents id
  callEnded = (callId: string, recentId: string) => {
    const h = this.heard[callId]
    if (!h) {
      console.log(`ai summary skip ${recentId}: call not heard`)
      return
    }
    if (this.hearing === callId) {
      aiAudioStop()
      this.hearing = ''
    }
    this.hideCaptions(callId)
    delete this.heard[callId]
    if (!this.summarize) {
      console.log(`ai summary skip ${recentId}: summary off`)
      this.removeDir(h.dir)
      return
    }
    // the last clip is written a moment after stop()
    setTimeout(() => this.summarizeCall(h, recentId), 1500)
  }
  private summarizeCall = async (
    h: { dir: string; clips: AiClip[]; lines: HeardLine[] },
    id: string,
  ) => {
    this.stopped[id] = false
    this.setSummary(id, { pct: 0 })
    // the Recents row is on disk before the model runs: if the app dies now the call stays
    await ctx.account.saveAccountsToLocalStorageWithoutDebounced()
    if (!(await memoryRoom(aiMemoryLeft, summaryMinMb, 20, sleepMs))) {
      console.log(`ai summary skip ${id}: low memory`)
      this.setSummary(id, undefined)
      this.removeDir(h.dir)
      return
    }
    if (this.stopped[id]) {
      this.removeDir(h.dir)
      return
    }
    const lines = [...h.lines]
    const done = new Set(h.lines.map(l => l.at + l.who))
    const todo = h.clips.filter(c => !done.has(c.at + c.who))
    try {
      for (let i = 0; i < todo.length; i++) {
        if (this.stopped[id]) {
          return
        }
        const l = await this.hear(todo[i]).catch(() => undefined)
        if (l) {
          console.log(`ai heard later ${l.who}: ${l.text}`)
          lines.push(l)
        }
        this.setSummary(id, { pct: Math.round(((i + 1) / todo.length) * 90) })
      }
      if (this.stopped[id] || !worthSummary(lines.map(l => l.orig || l.text))) {
        console.log(
          `ai summary skip ${id}: ${this.stopped[id] ? 'stopped' : `too few words in ${lines.length} lines`}`,
        )
        this.setSummary(id, undefined)
        return
      }
      lines.sort((a, b) => a.at - b.at)
      const said = lines.map(
        l =>
          `[${mmss(l.at)}] ${l.who === 'you' ? 'Me' : 'Them'}: ${l.orig || l.text}`,
      )
      const transcript = said.join('\n')
      // each line once (a phrase can come twice), numbered for the model; the quotes read in
      //   the app's language like the captions (design ai-done: English quotes on the English board)
      const seen = new Set<string>()
      const theirs = lines
        .map(l => ({ at: l.at, text: l.text, who: l.who }))
        .filter(l => !seen.has(l.text) && !!seen.add(l.text))
      const answer = await this.ask(
        [
          {
            role: 'system',
            content:
              'These are numbered lines of a phone call. Pick the 3 lines that matter most later: promises, dates, times, numbers, requests. Skip greetings and small talk. Answer with the 3 line numbers only, separated by commas.',
          },
          {
            role: 'user',
            content: theirs
              .map(
                (l, n) =>
                  `${n + 1}. ${l.who === 'you' ? 'Me' : 'Them'}: ${l.text}`,
              )
              .join('\n'),
          },
        ],
        20,
      )
      if (this.stopped[id]) {
        return
      }
      const quotes = pickLines(answer, theirs)
      console.log(`ai summary ${id}: ${JSON.stringify(quotes)}`)
      this.setSummary(id, { quotes, transcript })
    } catch (err) {
      console.log(`ai summary failed ${id}`, err)
      this.setSummary(id, undefined)
    } finally {
      this.removeDir(h.dir)
    }
  }
  private removeDir = (dir: string) =>
    RNFS.exists(dir)
      .then(e => (e ? RNFS.unlink(dir) : undefined))
      .catch(() => undefined)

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
    try {
      const text = await this.ask(hintPrompt(msgs, ctx.intl.locale), 100)
      const lines = cleanHints(text, msgs, ctx.intl.locale)
      const shown = fillHints(lines, msgs, ctx.intl.locale)
      console.log(`ai hints raw ${thread}: ${JSON.stringify(text)}`)
      console.log(
        `ai hints ${thread}: ${JSON.stringify(shown)} (model ${lines.length})`,
      )
      if (this.hintedId[thread] === last.id) {
        this.setHints(thread, shown.length ? shown : undefined)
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
              'You read business card photos and fill a contact form. Answer with this JSON only, every key filled from the card or "": {"company": "", "name": "", "title": "", "work": "", "mobile": "", "fax": "", "email": ""}. company: the company name in full as printed (with 株式会社 or Inc.). name: the person name as printed. title: department and job title. work: the office phone number. mobile: the mobile phone number only (携帯, Mobile, 070/080/090), else "". fax: the fax number. Copy the text exactly as printed.',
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
      const fields = parseCard(text)
      console.log(`ai card: ${JSON.stringify(fields)}`)
      return fields
    } finally {
      if (photo.startsWith('file://')) {
        RNFS.unlink(photo.slice(7)).catch(() => undefined)
      }
    }
  }

  init = async () => {
    if (!this.uses().length) {
      // a model downloaded before this rule is 1.4 GB of no use
      if (await RNFS.exists(this.dir)) {
        await RNFS.unlink(this.dir)
        console.log('ai off: too little memory, model files removed')
      }
      await RnAsyncStorage.removeItem('aiWanted')
      return
    }
    const sizes = await Promise.all(aiFiles.map(f => this.sizeOf(f.name)))
    const ready = aiFiles.every((f, i) => sizes[i] === f.size)
    this.set({
      summarize: (await RnAsyncStorage.getItem('aiSummarize')) === '1',
      summaries: JSON.parse(
        (await RnAsyncStorage.getItem('aiSummaries')) || '{}',
      ),
      canCaption: aiAudioAvailable && this.uses().includes('captions'),
    })
    if (aiAudioAvailable) {
      // no call runs at app start: clips left by a call the app did not see end are deleted
      const cleaned = this.removeDir(`${this.dir}/calls`)
      if (isAndroid) {
        // a call answered right at start (from a push) must not lose its new folder
        await cleaned
      }
      if (this.uses().some(u => u === 'captions' || u === 'summary')) {
        this.hearCalls()
      }
    }
    this.set({
      state: ready ? 'ready' : 'none',
      done: await this.diskDone(),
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
      // a finished file is kept over Cancel: count it from the start
      this.set({ done: await this.diskDone() })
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
      // a dropped file may keep nothing: the words, the bar and the next try use the disk
      this.set({ done: await this.diskDone() })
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
      const url = await headUrl(modelUrl + f.name)
      // a call or Wi-Fi loss during the HEAD had no job to stop
      if (!this.wanted || this.state !== 'downloading') {
        throw new Error('stopped')
      }
      const doneBefore = this.done - have
      const job = rejectOnDrop(RNFS.downloadFile, {
        fromUrl: url,
        toFile: have ? chunk : part,
        headers: have ? { Range: `bytes=${have}-` } : undefined,
        progressInterval: 1000,
        progress: (r: RNFS.DownloadProgressCallbackResultT) => {
          // a dropped job keeps its listener: its late words are not this try's
          if (r.jobId === this.jobId) {
            this.onProgress(doneBefore + have + r.bytesWritten)
          }
        },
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

  // the bytes really kept: each file, else its .part
  private diskDone = async () => {
    const sizes = await Promise.all(
      aiFiles.map(
        async f =>
          (await this.sizeOf(f.name)) || (await this.sizeOf(`${f.name}.part`)),
      ),
    )
    return sizes.reduce((s, n) => s + n, 0)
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
