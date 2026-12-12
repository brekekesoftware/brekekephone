import moment from 'moment'

// UC gives message times as 'YYYY-MM-DD HH:mm:ss' text, the mock and pushes as numbers
// true when a message joins the run above it: same day and at most 10 min later (no new time line)
export const isSameChatRun = (
  created: number | string,
  prev?: number | string,
) => {
  if (!prev) {
    return false
  }
  const d = moment(created)
  const p = moment(prev)
  return d.isSame(p, 'day') && d.diff(p) <= 10 * 60000
}
