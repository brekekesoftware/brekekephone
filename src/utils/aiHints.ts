// chat reply hints (design ai-reply): the prompt for the on-device model and the cleaning of its answer
import type { AiMessage } from '#/utils/aiEngine'

export type HintMsg = { me: boolean; text: string }

const jaText = /[぀-ヿ㐀-鿿]/
const latin = /[a-z]/i

// a past file or call message is UC JSON ({file_id, name} / {talklen}); sent as 'their message' the
//   model wrote a chip 'File ID: 6724…' (iPhone), so only real texts go to it
const isUcJson = (t: string) => {
  if (!t.startsWith('{')) {
    return false
  }
  try {
    const o = JSON.parse(t)
    return !!o && typeof o === 'object'
  } catch {
    return false
  }
}
// the reply language: their last message's, or the app's when it has no words ('👍')
const replyJa = (msgs: HintMsg[], locale: string) => {
  const t =
    [...msgs].reverse().find(m => !m.me && !isUcJson(m.text))?.text || ''
  return jaText.test(t) || (!latin.test(t) && locale === 'ja')
}

// on the iPhone the small model answered an older message of the chat ('Sure, I can join the
//   call.' under a '👍' or a 'Hi!', a42-a44) and wrote English under a Japanese message, so the
//   prompt holds only their last message and names the language; it asks for 5 replies because
//   the cleaning below drops some (too long, a copy, mixed language) and the chips show 3
export const hintPrompt = (all: HintMsg[], locale: string): AiMessage[] => {
  const msgs = all.filter(m => !isUcJson(m.text))
  const lang = replyJa(msgs, locale) ? 'Japanese' : 'English'
  const last = msgs[msgs.length - 1]
  return [
    {
      role: 'system',
      content: `You suggest replies in a work chat. Write 5 short replies to their message that I could send now, each at most 5 words, in ${lang}. One per line, no numbers, no quotes.`,
    },
    { role: 'user', content: `Their message:\n${last?.text || ''}` },
  ]
}

const hangul = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/
const words = (t: string) => t.trim().split(/\s+/).length
const same = (t: string) => t.toLowerCase().replace(/[\s.!?。！？、,]/g, '')

// a chip holds a short reply: at most 6 words (Japanese: 15 characters), in the reply language
export const cleanHints = (text: string, msgs: HintMsg[], locale: string) => {
  const ja = replyJa(msgs, locale)
  const seen = new Set<string>()
  return (
    text
      .split('\n')
      .map(l => l.replace(/^[-*\d.)\s"「]+|["」]+$/g, '').trim())
      .filter(Boolean)
      // the model's lead-in ('Here are 5 short replies:', iPhone) is no reply
      .filter(l => !/[:：]$/.test(l))
      .filter(l =>
        ja
          ? jaText.test(l) && !hangul.test(l) && l.length <= 15
          : !jaText.test(l) && !hangul.test(l) && words(l) <= 6,
      )
      // a copy of a chat message ('Can you join the call at 3pm?' under it); a short greeting
      //   back ('Hi!') is a fine reply
      .filter(l => words(l) < 3 || !msgs.some(m => same(m.text) === same(l)))
      .filter(l => !seen.has(l) && !!seen.add(l))
      .slice(0, 3)
  )
}

// the design shows 3 chips; the small model sometimes leaves 1-2 good lines (a45: a mixed-Korean
//   line and 3 repeats), so short replies that fit any work message fill the rest
const stock = {
  ja: ['了解しました', 'ありがとうございます', '確認します'],
  en: ['Got it.', 'Thanks!', 'Will do.'],
}
export const fillHints = (lines: string[], msgs: HintMsg[], locale: string) => {
  if (!lines.length) {
    return lines
  }
  const out = [...lines]
  for (const s of stock[replyJa(msgs, locale) ? 'ja' : 'en']) {
    if (out.length >= 3) {
      break
    }
    if (!out.some(l => same(l) === same(s))) {
      out.push(s)
    }
  }
  return out
}
