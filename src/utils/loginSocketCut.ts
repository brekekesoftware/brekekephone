// Chrome hides the HTTP status of a refused handshake, so the web asks whether the server is up after a socket closed before it opened.
// One such close can also be a socket that died in a network cut while the server is back by the time of the answer,
// so only a second one in a row counts as a refused login (a wrong password is then tried twice)
const closedOnce = new Set<string>()

export const clearClosedBeforeOpen = (account: string) => {
  closedOnce.delete(account)
}

export const isClosedBeforeOpenRejected = (p: {
  account: string
  serverUp: boolean
}) => {
  const again = closedOnce.delete(p.account)
  if (p.serverUp && !again) {
    closedOnce.add(p.account)
  }
  return p.serverUp && again
}
