// design settings-debug-files: brekeke_phone_log_20261215_084646.txt -> 2026-12-15.log
// The log rolls to a new file at ~300 kB, so a day can have several files:
// then add the time (and the seconds when the minute repeats too).
const re = /^brekeke_phone_log_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/
export const logLabel = (name: string, all: string[] = []) => {
  const m = re.exec(name)
  if (!m) {
    const d = /^brekeke_phone_log_(\d{4})(\d{2})(\d{2})/.exec(name)
    return d ? `${d[1]}-${d[2]}-${d[3]}.log` : name
  }
  const day = `${m[1]}-${m[2]}-${m[3]}`
  const others = all
    .filter(n => n !== name)
    .map(n => re.exec(n))
    .filter(
      (o): o is RegExpExecArray =>
        !!o && o[1] + o[2] + o[3] === m[1] + m[2] + m[3],
    )
  if (!others.length) {
    return `${day}.log`
  }
  const sameMinute = others.some(o => o[4] + o[5] === m[4] + m[5])
  return `${day} ${m[4]}:${m[5]}${sameMinute ? `:${m[6]}` : ''}.log`
}
