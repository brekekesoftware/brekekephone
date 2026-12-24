// Chrome hides the HTTP status of a refused handshake, so the web asks whether the server is up after a socket closed before it opened
export const isClosedBeforeOpenRejected = (p: {
  account: string
  serverUp: boolean
}) => p.serverUp

export const clearClosedBeforeOpen = (_account: string) => {}
