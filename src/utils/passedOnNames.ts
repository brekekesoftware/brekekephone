// Board incoming-passed: names for a passed-on call (the real caller and the colleague).
// The PBX user list may not hold them yet (fresh start, 'Add all users' off): then
// known() is empty and the names come from one server look-up. Before, the iPhone rang
// with '1410' and 'Passed on by 102' (12-20).
export type PassedOnNameUser = { id: string; name: string }

export const passedOnNames = async (o: {
  caller: string
  from: string
  fromName?: string
  known: (id: string) => string | undefined
  fetch: (ids: string[]) => Promise<PassedOnNameUser[] | undefined>
}) => {
  const { caller, from } = o
  let callerName = o.known(caller) || ''
  let fromName = o.fromName || o.known(from) || ''
  const miss = [...(callerName ? [] : [caller]), ...(fromName ? [] : [from])]
  if (miss.length) {
    const users = await o.fetch(miss).catch(() => undefined)
    const nameOf = (id: string) => users?.find(u => u.id === id)?.name || ''
    callerName = callerName || nameOf(caller)
    fromName = fromName || nameOf(from)
  }
  return {
    partyName: callerName || caller,
    passedBy: !fromName || fromName === from ? from : `${fromName} (${from})`,
  }
}
