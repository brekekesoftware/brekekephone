// Android keeps the PBX/UC sockets open after Wi-Fi goes off, so pbxState stayed 'success'
// and Delete / Resume / file send waited for nothing. When the drop lasts, mark the links
// down the way a closed socket does (api onPBXConnectionStopped). SIP (calls) is left alone.
type AuthLinks = {
  pbxState: string
  ucState: string
  pbxTotalFailure: number
  pbxConnectedAt: number
}

export const markLinksDownAfterDrop = (auth: AuthLinks) => {
  if (auth.pbxState === 'success') {
    auth.pbxState = 'stopped'
    auth.pbxTotalFailure += 1
    auth.pbxConnectedAt = 0
  }
  if (auth.ucState === 'success') {
    auth.ucState = 'stopped'
  }
}
