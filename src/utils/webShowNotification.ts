import { isWeb } from '#/config'
import { embedApi } from '#/embed/embedApi'
import { isEmbed } from '#/embed/polyfill'
import { ctx } from '#/stores/ctx'
import { jsonStable } from '#/utils/jsonStable'

let cache: { [k: string]: string } = {}

// favicon.ico beside webphone.js: currentScript is only set while that script
// runs, so read it on load. Undefined (module, eval) keeps the browser icon
const getScriptIcon = () => {
  try {
    const { src } = document.currentScript as HTMLScriptElement
    return src ? new URL('favicon.ico', src).href : undefined
  } catch {
    return undefined
  }
}
const scriptIcon = isWeb ? getScriptIcon() : undefined

if (isWeb) {
  window.addEventListener('focus', () => {
    if (
      !isEmbed ||
      !embedApi._notificationOptions?.closeAllNotificationOnFocus
    ) {
      return
    }
    Object.values(cache).forEach(notificationId => {
      window.Brekeke.WebNotification.closeNotification({ notificationId })
    })
    cache = {}
  })
}

export const webCloseNotification = ({
  type,
  id,
}: {
  type: 'call' | 'chat'
  id: string
}) => {
  const k = jsonStable({
    type,
    id,
  })
  const notificationId = cache[k]
  if (!notificationId) {
    return
  }
  window.Brekeke.WebNotification.closeNotification({ notificationId })
  delete cache[k]
}

export const webShowNotification = ({
  type,
  id,
  body,
  tag,
  title,
  timeout,
  interval,
}: {
  type: 'call' | 'chat'
  id: string
  body: string
  tag: string
  title?: string
  timeout?: number
  interval?: number
}) => {
  if (ctx.auth.pbxConfig?.['webphone.desktop.notification'] === 'false') {
    return
  }

  if (
    isEmbed &&
    embedApi._notificationOptions?.dontShowNotificationIfFocusing &&
    document.hasFocus()
  ) {
    return
  }

  if (!interval) {
    interval = 15000
    if (isEmbed && embedApi._notificationOptions?.notificationInterval) {
      interval = embedApi._notificationOptions.notificationInterval
    }
  }

  const k = jsonStable({
    type,
    id,
  })
  // Phone browsers have no page notifications: iOS Safari has no
  //   window.Notification and Android Chrome throws on `new Notification`.
  //   Skip the OS notice there instead of raising the global error box (#28).
  if (typeof window.Notification !== 'function') {
    return
  }
  const notification = window.Brekeke.WebNotification
  try {
    const notificationId: string = notification.showNotification({
      document,
      timeout,
      interval,
      title: title ? title : ctx.global.productName,
      renotify: true,
      body,
      tag,
      icon: isEmbed
        ? scriptIcon
        : new URL('favicon.ico', document.baseURI).href,
      noisiness: 1,
      onclick: (e: unknown) => {
        window.focus()
        notification.closeNotification({ notificationId })
        delete cache[k]
      },
      onclose: (e: unknown) => {
        notification.closeNotification({ notificationId })
        delete cache[k]
      },
    })
    cache[k] = notificationId
  } catch (err) {
    console.warn('webShowNotification: OS notification not shown', err)
  }
}
