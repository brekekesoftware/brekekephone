// chat reply hints (design ai-reply): the prompt for the on-device model and the cleaning of its answer
import type { AiMessage } from '#/utils/aiEngine'

export type HintMsg = { me: boolean; text: string }

const jaText = /[぀-ヿ㐀-鿿]/
const latin = /[a-z]/i

// the reply language: their last message's, or the app's when it has no words ('👍')
const replyJa = (msgs: HintMsg[], locale: string) => {
  const t = [...msgs].reverse().find(m => !m.me)?.text || ''
  return jaText.test(t) || (!latin.test(t) && locale === 'ja')
}

// on the iPhone the small model answered an older message of the chat ('Sure, I can join the
//   call.' under a '👍') and wrote English under a Japanese message, so the prompt names the
//   language and puts their last message last
export const hintPrompt = (msgs: HintMsg[], locale: string): AiMessage[] => {
  const lang = replyJa(msgs, locale) ? 'Japanese' : 'English'
  const last = msgs[msgs.length - 1]
  const before = msgs
    .slice(-6, -1)
    .map(m => `${m.me ? 'Me' : 'Them'}: ${m.text}`)
    .join('\n')
  return [
    {
      role: 'system',
      content: `You suggest replies in a work chat. Write 3 short replies to their last message that I could send now, each at most 5 words, in ${lang}. One per line, no numbers, no quotes.`,
    },
    {
      role: 'user',
      content:
        (before ? `Earlier in the chat:\n${before}\n\n` : '') +
        `Their last message:\n${last?.text || ''}`,
    },
  ]
}

// a chip holds a short reply: at most 6 words (Japanese: 15 characters), in the reply language
export const cleanHints = (text: string, msgs: HintMsg[], locale: string) => {
  const ja = replyJa(msgs, locale)
  const seen = new Set<string>()
  return text
    .split('\n')
    .map(l => l.replace(/^[-*\d.)\s"「]+|["」]+$/g, '').trim())
    .filter(Boolean)
    .filter(l =>
      ja
        ? jaText.test(l) && l.length <= 15
        : !jaText.test(l) && l.split(/\s+/).length <= 6,
    )
    .filter(l => !seen.has(l) && !!seen.add(l))
    .slice(0, 3)
}
