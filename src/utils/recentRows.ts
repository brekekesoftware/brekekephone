import moment from 'moment'

type Call = {
  partyNumber: string
  created: string
  incoming: boolean
  answered: boolean
  reason?: string
}

// recent call times are saved as 'HH:mm - MMM D' text (no year)
export const recentCreatedAt = (c: Call) => {
  const m = moment(c.created, 'HH:mm - MMM D', 'en')
  if (m.isAfter(moment().endOf('day'))) {
    m.subtract(1, 'year')
  }
  return m
}

export const isMissedCall = (c: Call) => c.incoming && !c.answered && !c.reason

// true when a call joins the row above it on the Recents page:
// same number, same day, both missed or both not
export const isSameRecentRow = (c: Call, prev?: Call) =>
  !!prev &&
  !!c.partyNumber &&
  prev.partyNumber === c.partyNumber &&
  recentCreatedAt(prev).isSame(recentCreatedAt(c), 'day') &&
  isMissedCall(prev) === isMissedCall(c)

// how many calls from the start of the list fill the given number of rows
// (calls that join a row do not count as a new row)
export const callsForRows = (calls: Call[], rows: number) => {
  let n = 0
  for (let i = 0; i < calls.length; i++) {
    if (!isSameRecentRow(calls[i], calls[i - 1])) {
      n++
      if (n > rows) {
        return i
      }
    }
  }
  return calls.length
}
