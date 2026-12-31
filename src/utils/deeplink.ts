import { Linking } from 'react-native'

import { compareAccountPartial, toPhoneIndex } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import type { UrlParams } from '#/utils/deeplink-parse'
import { parse, toAccountSettings } from '#/utils/deeplink-parse'

export const urls = {
  phoneappli: {
    USERS: 'pa-rtk://directory?type=users',
    HISTORY_CALLED: 'pa-rtk://history?type=called',
  },
}

export const openLinkSafely = async (url: string) => {
  if (!url) {
    return
  }
  try {
    await Linking.openURL(url)
  } catch (err) {
    console.error(`Linking.openURL ${url} error: `, err)
  }
}

// a link with a new password or pwhash is a user action: pass it on
const authDiffers = (
  ca: { pbxPassword?: string; pbxPasswordHash?: string },
  p: UrlParams,
) =>
  (!!p.pwhash && p.pwhash !== (ca.pbxPasswordHash || '')) ||
  (!p.pwhash &&
    !!p.password &&
    (!!ca.pbxPasswordHash || p.password !== ca.pbxPassword))

let alreadyHandleFirstOpen = false
export const isAlreadyHandleFirstOpen = () => alreadyHandleFirstOpen

let urlParams: Promise<UrlParams | null> | UrlParams | null = null
export const getUrlParams = async () => {
  if (alreadyHandleFirstOpen) {
    return urlParams
  }
  alreadyHandleFirstOpen = true
  Linking.addEventListener('url', e => {
    urlParams = parse(e.url)
    if (!urlParams) {
      return
    }
    // custom page URL has no account params → bypass account match check
    if (urlParams.customPageId) {
      ctx.auth.handleUrlParams()
      return
    }
    const ca = ctx.auth.getCurrentAccount()
    // a push sign-in clears the current account while it runs: do not race it
    if (!ca && ctx.auth.isSigningInByNotification) {
      return
    }
    // compareAccountPartial omits phone index; a link with a new index must not early-return
    // signed out (no current account): the link must still be handled
    if (
      ca &&
      compareAccountPartial(ca, {
        pbxHostname: urlParams.host,
        pbxPort: urlParams.port,
        pbxUsername: urlParams.user,
        pbxTenant: urlParams.tenant,
      }) &&
      toPhoneIndex(ca.pbxPhoneIndex) === toPhoneIndex(urlParams.phone_idx) &&
      !Object.keys(toAccountSettings(urlParams)).length &&
      !authDiffers(ca, urlParams)
    ) {
      console.log('deeplink: link ignored, same account and nothing new')
      return
    }
    ctx.auth.handleUrlParams()
  })
  urlParams = Linking.getInitialURL().then(parse)
  return urlParams
}

export const clearUrlParams = () => {
  urlParams = null
}
export const cleanUpDeepLink = () => {
  alreadyHandleFirstOpen = false
  urlParams = null
  Linking.removeAllListeners('url')
}
