// Call summary helpers for the on-device model (no app imports: tested with plain node)
export const mmss = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

// "Exact words from the call" (design): the model only names line numbers (on the Mac,
//   asked for JSON quotes it wrote broken JSON); the quotes are our own lines, word for word
export const pickLines = (
  answer: string,
  lines: { at: number; text: string }[],
): [string, string][] =>
  [...new Set((answer.match(/\d+/g) || []).map(Number))]
    .filter(n => n >= 1 && n <= lines.length)
    .slice(0, 3)
    .sort((a, b) => a - b)
    .map(n => [mmss(lines[n - 1].at), lines[n - 1].text])
