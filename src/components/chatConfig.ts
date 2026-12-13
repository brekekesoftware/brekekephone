import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { chatDay, chatRowWhen } from '#/utils/chatDay'

export const numberOfChatsPerLoad = 20

const dayWords = () => ({
  locale: ctx.intl.locale,
  today: intl`Today`,
  yesterday: intl`Yesterday`,
})

// 'Today' / 'Yesterday' / 'Dec 12' / '12月12日'
export const formatDateSemantic = (d0: number | string) =>
  chatDay(d0, dayWords())

// a chat list row: '9:05' today, else the day only
export const formatDateTimeSemantic = (str: number | string) =>
  chatRowWhen(str, dayWords())
