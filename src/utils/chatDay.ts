import moment from 'moment'

// Day and time words for chat rows and chat time lines, in the design's forms
// (design-boards/screens/common.js dayLabel/hhmm): '9:05', 'Yesterday' / '昨日',
// 'Dec 12' / '12月12日', another year 'Dec 12, 2025' / '2025年12月12日'
export type ChatDayWords = {
  locale: string
  today: string
  yesterday: string
}

export const chatTime = (d0: number | string) => moment(d0).format('H:mm')

export const chatDay = (
  d0: number | string,
  w: ChatDayWords,
  now: number = Date.now(),
) => {
  const d = moment(d0)
  const t = moment(now)
  const n = t.clone().startOf('day').diff(d.clone().startOf('day'), 'days')
  if (n === 0) {
    return w.today
  }
  if (n === 1) {
    return w.yesterday
  }
  const ja = w.locale === 'ja'
  const sameYear = d.year() === t.year()
  if (ja) {
    const md = `${d.month() + 1}月${d.date()}日`
    return sameYear ? md : `${d.year()}年${md}`
  }
  const md = d.clone().locale('en').format('MMM D')
  return sameYear ? md : `${md}, ${d.year()}`
}

// a chat list row: today only the time, else only the day (like the design's rows)
// a row with no time (an old saved group row) shows none: moment(undefined) is now
export const chatRowWhen = (
  d0: number | string | undefined,
  w: ChatDayWords,
  now: number = Date.now(),
) => {
  if (!d0) {
    return ''
  }
  const d = moment(d0)
  return d.isSame(moment(now), 'day') ? chatTime(d0) : chatDay(d0, w, now)
}
