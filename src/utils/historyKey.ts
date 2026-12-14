// a SIP session id restarts at 1 after a reconnect, so a call without a pn id adds its start time
export const historyKey = (
  c: { id: string; pnId?: string; createdAt?: number },
  isCall: boolean,
) => (isCall ? c.pnId || `${c.id}-${c.createdAt}` : c.id)
