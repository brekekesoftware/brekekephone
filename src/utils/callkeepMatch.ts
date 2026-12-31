export type CallKeepMatchCall = {
  pnId?: string
  callkeepUuid?: string
  incoming?: boolean
  answered?: boolean
  callkeepAlreadyAnswered?: boolean
  callkeepAlreadyRejected?: boolean
  isAboutToHangup?: boolean
}
export type CallKeepMatchOptions = {
  includingOutgoing?: boolean
  includingAnswered?: boolean
  includingRejected?: boolean
}

// does the callkeep event for `uuid` belong to call `c`
// pnId: the pn id mapped to uuid (undefined when unknown)
// uuidEnded: uuid was already ended by js, its mapping is gone
export const callKeepMatches = (
  c: CallKeepMatchCall,
  uuid: string,
  pnId: string | undefined,
  uuidEnded: boolean,
  o?: CallKeepMatchOptions,
) =>
  // an ended uuid lost its pn id: only its own call may match, never another ringing one
  (uuidEnded && !pnId
    ? c.callkeepUuid === uuid
    : (!pnId || c.pnId === pnId) &&
      (!c.callkeepUuid || c.callkeepUuid === uuid)) &&
  (!!o?.includingOutgoing || !!c.incoming) &&
  (!!o?.includingAnswered || (!c.answered && !c.callkeepAlreadyAnswered)) &&
  (!!o?.includingRejected || !c.callkeepAlreadyRejected) &&
  !c.isAboutToHangup
