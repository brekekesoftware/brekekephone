import { ctx } from '#/stores/ctx'

export const cancelRecentPn = (n?: CancelRecentPn) => {
  // first: onSipUaCancel forgets the push of this call
  ctx.call.markCancelledPn(n)
  ctx.call.onSipUaCancel(n)
}

export type CancelRecentPn = {
  pnId?: string
  completedElseWhere?: boolean
  completedBy?: string
}
