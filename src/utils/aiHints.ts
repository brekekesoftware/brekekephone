// chat reply hints (design ai-reply): the prompt for the on-device model and the cleaning of its answer
import type { AiMessage } from '#/utils/aiEngine'

export type HintMsg = { me: boolean; text: string }

export const hintPrompt = (msgs: HintMsg[], _locale: string): AiMessage[] => [
  {
    role: 'system',
    content:
      'You suggest replies in a work chat. Write 3 short replies I could send next, each at most 5 words, in the same language as the chat. One per line, no numbers, no quotes.',
  },
  {
    role: 'user',
    content: msgs
      .slice(-6)
      .map(m => `${m.me ? 'Me' : 'Them'}: ${m.text}`)
      .join('\n'),
  },
]

export const cleanHints = (text: string, _msgs: HintMsg[], _locale: string) =>
  text
    .split('\n')
    .map(l => l.replace(/^[-*\d.)\s"「]+|["」]+$/g, '').trim())
    .filter(Boolean)
    .slice(0, 3)
