// Call summary helpers for the on-device model (no app imports: tested with plain node)
export const mmss = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

// the stored transcript is '[mm:ss] Me|Them: words' per line (also fed to the model);
//   the open transcript shows who spoke and the words only (board ai-transcript has no time)
export const transcriptTurns = (transcript: string) =>
  transcript
    .split('\n')
    .filter(l => l.trim())
    .map(l => {
      const m = /^\[\d+:\d+\] (Me|Them): (.*)$/.exec(l.trim())
      return m ? { me: m[1] === 'Me', text: m[2] } : { me: undefined, text: l }
    })

// what a line holds that matters later: numbers, dates and times, promises and requests (EN + JA)
const numberRe =
  /\d|\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundred|thousand)\b|[一二三四五六七八九十百千万]/i
const timeRe =
  /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december|today|tomorrow|tonight|morning|afternoon|evening|noon|week|month|am|pm|a\.m\.|p\.m\.|o'clock)\b|\d(am|pm)\b|曜|月|日|時|明日|今日|来週|今週|午前|午後|朝|夜/i
const actionRe =
  /\b(i'll|i will|we'll|we will|please|can you|could you|need|must|send|call|confirm|deliver|pay)\b|お願い|ください|送ります|します|予定|確認|場所|会議/i
const factScore = (text: string) =>
  (numberRe.test(text) ? 3 : 0) +
  (timeRe.test(text) ? 2 : 0) +
  (actionRe.test(text) ? 1 : 0)

// a call with almost no words gets no summary: on a silent iPhone call (a47) a quiet room sound was
//   heard as 'Hi.' and the summary quoted only that. Words: Latin words, or 2 Japanese characters each
export const worthSummary = (texts: string[]) => {
  const all = texts.join(' ')
  const latin = (all.match(/[A-Za-z0-9']+/g) || []).length
  const cjk = (all.match(/[\u3040-\u30ff\u3400-\u9fff]/g) || []).length
  return latin + cjk / 2 >= 5
}

// a line of filler words only ('Uh, uh, uh, uh.') is never a quote
const filler = /^(?:(?:uh+|um+|er+|erm|ah+|hm+|mm+|eh)[\s,.!?…-]*)+$/i

// "Exact words from the call" (design): the quotes are our own lines, word for word. The model
//   names line numbers, but the small model is weak at it (on the iPhone it copied the prompt's
//   example '2, 4, 5'), so a line's facts count most and the model's pick only breaks ties
export const pickLines = (
  answer: string,
  lines: { at: number; text: string }[],
): [string, string][] => {
  const named = new Set((answer.match(/\d+/g) || []).map(Number))
  return lines
    .map((l, i) => ({ i, s: factScore(l.text) + (named.has(i + 1) ? 1 : 0) }))
    .filter(({ i }) => !filler.test(lines[i].text.trim()))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, 3)
    .sort((a, b) => a.i - b.i)
    .map(({ i }) => [mmss(lines[i].at), lines[i].text])
}

// iPhone 13 mini: memory was critical during the call, the
//   summary right after it made the GPU compile a new kernel, iOS had killed the compiler, the
//   model library aborted (signal 11). So the summary waits until the app has room again;
//   read() gives MB left, or undefined where it is not known (then it does not wait)
export const memoryRoom = async (
  read: () => Promise<number | undefined>,
  minMb: number,
  tries: number,
  sleep: (ms: number) => Promise<unknown>,
) => {
  for (let i = 0; i < tries; i++) {
    const mb = await read()
    if (mb === undefined || mb >= minMb) {
      return true
    }
    await sleep(1000)
  }
  return false
}
