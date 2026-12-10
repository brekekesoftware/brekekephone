import moment from 'moment'

import { intl } from '#/stores/intl'

export const numberOfChatsPerLoad = 20

export const formatDateSemantic = (d0: number | string) => {
  const d = moment(d0)
  const t = moment()
  if (d.format('yyyy') !== t.format('yyyy')) {
    return d.format('DD/MM/yyyy') // TODO: intl
  }
  const today = t.format('MMM D')
  const yesterday = t.add(-1, 'days').format('MMM D')
  const date = d.format('MMM D') // TODO: intl
  return date === today
    ? intl`Today`
    : date === yesterday
      ? intl`Yesterday`
      : date
}

export const formatDateTimeSemantic = (str: number | string) => {
  const d = moment(str)
  const t = moment()
  let date = ''
  if (d.format('yyyy') !== t.format('yyyy')) {
    date = d.format('DD/MM/yyyy') // TODO: intl
  } else if (d.format('MMM D') !== t.format('MMM D')) {
    date = d.format('MMM D') // TODO: intl
  }
  if (date) {
    date = ' ' + date
  }
  const time = moment(str).format('HH:mm') // TODO: intl
  return time + date
}
