import RNCallKeep from 'react-native-callkeep'

import { isIos } from '#/config'
import type { Account } from '#/stores/accountStore'
import type { ParsedPn } from '#/utils/PushNotification-parse'

// iOS: a call that is surely over is kept in native, so a late push of it does not
// ring. logged: the user saw it, or it is in Recents already
export const markPnEnded = (
  from: { pn?: ParsedPn; pnId?: string; account?: Account },
  logged: boolean,
) => {
  if (!isIos) {
    return
  }
  const { pn, pnId, account } = from
  if (pn?.id) {
    RNCallKeep.markPnEnded({
      pnId: pn.id,
      user: pn.to,
      tenant: pn.tenant,
      host: pn.pbxHostname,
      port: pn.pbxPort,
      pushTime: pn.time,
      logged,
    })
    return
  }
  // a SIP notice or session only knows the id: the rest is the signed in account
  if (pnId && account) {
    RNCallKeep.markPnEnded({
      pnId,
      user: account.pbxUsername,
      tenant: account.pbxTenant,
      host: account.pbxHostname,
      port: account.pbxPort,
      logged,
    })
  }
}
